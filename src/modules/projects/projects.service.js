const crypto = require('crypto');
const { prisma } = require('../../config/database');
const AppError = require('../../common/errors/app-error');
const ERROR_CODES = require('../../common/errors/error-codes');
const {
  parsePagination,
  buildPaginationMeta,
  parseSorting,
} = require('../../common/utils/pagination');
const {
  toCents,
  toNumber,
  centsToDecimalString,
  computeProgressPercent,
} = require('../../common/utils/money');

function generateInvoiceNumber() {
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, '0');
  const d = String(now.getUTCDate()).padStart(2, '0');
  const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `INV-${y}${m}${d}-${suffix}`;
}

/**
 * Calculates invoice item subtotals, subtotal, tax, discount, and total
 * strictly on the backend using integer cents.
 */
function calculateInvoiceAmounts({ items, tax = 0, discount = 0 }) {
  let subtotalCents = 0;

  const computedItems = items.map((item) => {
    const qty = toNumber(item.quantity);
    const unitPriceCents = toCents(item.unitPrice);

    if (qty <= 0 || unitPriceCents < 0) {
      throw AppError.badRequest(
        'Invoice item quantity must be positive and unitPrice must be non-negative',
        ERROR_CODES.INVALID_MONETARY_VALUE
      );
    }

    const itemSubtotalCents = Math.round(qty * unitPriceCents);
    subtotalCents += itemSubtotalCents;

    return {
      description: item.description,
      quantity: qty.toFixed(2),
      unitPrice: centsToDecimalString(unitPriceCents),
      subtotal: centsToDecimalString(itemSubtotalCents),
    };
  });

  const taxCents = toCents(tax);
  const discountCents = toCents(discount);

  if (taxCents < 0 || discountCents < 0) {
    throw AppError.badRequest(
      'Tax and discount must be non-negative values',
      ERROR_CODES.INVALID_MONETARY_VALUE
    );
  }

  const totalCents = subtotalCents + taxCents - discountCents;
  if (totalCents < 0) {
    throw AppError.badRequest(
      'Invoice discount cannot exceed subtotal plus tax',
      ERROR_CODES.INVALID_INVOICE_TOTAL
    );
  }

  return {
    computedItems,
    subtotalCents,
    taxCents,
    discountCents,
    totalCents,
  };
}

function validateAndBuildInstallments(installments, totalCents, defaultDueDate) {
  if (!installments || installments.length === 0) {
    if (totalCents === 0) {
      return [];
    }
    return [
      {
        name: 'Full Payment',
        amount: centsToDecimalString(totalCents),
        dueDate: defaultDueDate,
        status: 'UNPAID',
      },
    ];
  }

  let installmentsSumCents = 0;
  const computedInstallments = installments.map((inst) => {
    const amountCents = toCents(inst.amount);
    if (amountCents <= 0) {
      throw AppError.badRequest(
        'Installment amount must be greater than 0',
        ERROR_CODES.INVALID_MONETARY_VALUE
      );
    }
    installmentsSumCents += amountCents;
    return {
      name: inst.name,
      amount: centsToDecimalString(amountCents),
      dueDate: inst.dueDate,
      status: 'UNPAID',
    };
  });

  if (installmentsSumCents !== totalCents) {
    throw AppError.badRequest(
      `Sum of payment installments (${centsToDecimalString(installmentsSumCents)}) must equal invoice total (${centsToDecimalString(totalCents)})`,
      ERROR_CODES.INVALID_INSTALLMENT_TOTAL
    );
  }

  return computedInstallments;
}

function attachInvoiceSummary(project) {
  if (!project.invoice) {
    return project;
  }

  let paidCents = 0;
  if (Array.isArray(project.invoice.installments)) {
    for (const inst of project.invoice.installments) {
      if (Array.isArray(inst.payments)) {
        for (const payment of inst.payments) {
          if (payment.status === 'COMPLETED') {
            paidCents += toCents(payment.amount);
          }
        }
      }
    }
  }

  const totalCents = toCents(project.invoice.total);
  const remainingCents = Math.max(0, totalCents - paidCents);

  return {
    ...project,
    invoice: {
      ...project.invoice,
      paidAmount: centsToDecimalString(paidCents),
      remainingAmount: centsToDecimalString(remainingCents),
      paymentProgress: computeProgressPercent(paidCents, totalCents),
    },
  };
}

async function createProject(userId, payload) {
  // 1. Validate the client belongs to the authenticated user
  const client = await prisma.client.findFirst({
    where: {
      id: payload.clientId,
      userId,
    },
    select: { id: true },
  });

  if (!client) {
    throw AppError.notFound(
      'Client not found or does not belong to the authenticated user',
      ERROR_CODES.CLIENT_NOT_FOUND
    );
  }

  const { invoice: invoiceInput } = payload;

  // 2. Calculate invoice totals on backend
  const { computedItems, subtotalCents, taxCents, discountCents, totalCents } =
    calculateInvoiceAmounts({
      items: invoiceInput.items,
      tax: invoiceInput.tax,
      discount: invoiceInput.discount,
    });

  // 3. Validate installment amounts equal invoice total
  const computedInstallments = validateAndBuildInstallments(
    invoiceInput.installments,
    totalCents,
    invoiceInput.dueDate
  );

  const initialInvoiceStatus = totalCents === 0 ? 'PAID' : 'UNPAID';

  // 4. Perform all creates inside a single Prisma transaction
  const createdProject = await prisma.$transaction(async (tx) => {
    const project = await tx.project.create({
      data: {
        userId,
        clientId: client.id,
        name: payload.name,
        description: payload.description ?? null,
        status: payload.status,
        startDate: payload.startDate ?? null,
        deadline: payload.deadline ?? null,
      },
    });

    await tx.invoice.create({
      data: {
        userId,
        clientId: client.id,
        projectId: project.id,
        invoiceNumber: generateInvoiceNumber(),
        issueDate: invoiceInput.issueDate ?? new Date(),
        dueDate: invoiceInput.dueDate,
        subtotal: centsToDecimalString(subtotalCents),
        tax: centsToDecimalString(taxCents),
        discount: centsToDecimalString(discountCents),
        total: centsToDecimalString(totalCents),
        status: initialInvoiceStatus,
        notes: invoiceInput.notes ?? null,
        items: {
          create: computedItems,
        },
        installments: {
          create: computedInstallments,
        },
      },
    });

    return tx.project.findUnique({
      where: { id: project.id },
      include: {
        client: {
          select: {
            id: true,
            name: true,
            company: true,
            email: true,
          },
        },
        invoice: {
          include: {
            items: true,
            installments: {
              orderBy: { dueDate: 'asc' },
              include: { payments: true },
            },
          },
        },
      },
    });
  });

  return attachInvoiceSummary(createdProject);
}

async function listProjects(userId, query) {
  const { page, limit, skip } = parsePagination(query);
  const orderBy = parseSorting(
    query,
    ['name', 'status', 'startDate', 'deadline', 'createdAt', 'updatedAt'],
    'createdAt',
    'desc'
  );

  const where = { userId };

  if (query.status) {
    where.status = query.status;
  }

  if (query.clientId) {
    where.clientId = query.clientId;
  }

  if (query.search) {
    where.OR = [
      { name: { contains: query.search, mode: 'insensitive' } },
      { description: { contains: query.search, mode: 'insensitive' } },
      { client: { name: { contains: query.search, mode: 'insensitive' } } },
    ];
  }

  const [projects, total] = await Promise.all([
    prisma.project.findMany({
      where,
      skip,
      take: limit,
      orderBy,
      include: {
        client: {
          select: {
            id: true,
            name: true,
            company: true,
            email: true,
          },
        },
        invoice: {
          include: {
            installments: {
              include: {
                payments: {
                  where: { status: 'COMPLETED' },
                  select: { amount: true, status: true },
                },
              },
            },
          },
        },
      },
    }),
    prisma.project.count({ where }),
  ]);

  return {
    items: projects.map(attachInvoiceSummary),
    meta: buildPaginationMeta({ page, limit, total }),
  };
}

async function getProjectById(userId, projectId) {
  const project = await prisma.project.findFirst({
    where: {
      id: projectId,
      userId,
    },
    include: {
      client: true,
      invoice: {
        include: {
          items: true,
          installments: {
            orderBy: { dueDate: 'asc' },
            include: {
              payments: {
                orderBy: { paymentDate: 'desc' },
              },
            },
          },
        },
      },
    },
  });

  if (!project) {
    throw AppError.notFound('Project not found', ERROR_CODES.PROJECT_NOT_FOUND);
  }

  return attachInvoiceSummary(project);
}

async function updateProject(userId, projectId, data) {
  const existing = await prisma.project.findFirst({
    where: {
      id: projectId,
      userId,
    },
    select: {
      id: true,
      startDate: true,
      deadline: true,
    },
  });

  if (!existing) {
    throw AppError.notFound('Project not found', ERROR_CODES.PROJECT_NOT_FOUND);
  }

  const effectiveStart = data.startDate !== undefined ? data.startDate : existing.startDate;
  const effectiveDeadline = data.deadline !== undefined ? data.deadline : existing.deadline;
  if (effectiveStart && effectiveDeadline && effectiveDeadline < effectiveStart) {
    throw AppError.badRequest(
      'Project deadline cannot be earlier than startDate',
      ERROR_CODES.VALIDATION_ERROR
    );
  }

  if (data.clientId) {
    const newClient = await prisma.client.findFirst({
      where: {
        id: data.clientId,
        userId,
      },
      select: { id: true },
    });

    if (!newClient) {
      throw AppError.notFound(
        'Target client not found or does not belong to the authenticated user',
        ERROR_CODES.CLIENT_NOT_FOUND
      );
    }
  }

  const updated = await prisma.$transaction(async (tx) => {
    const project = await tx.project.update({
      where: { id: existing.id },
      data,
    });

    // Keep linked invoice clientId synchronized if project client changed
    if (data.clientId) {
      await tx.invoice.updateMany({
        where: {
          projectId: existing.id,
          userId,
        },
        data: {
          clientId: data.clientId,
        },
      });
    }

    return tx.project.findUnique({
      where: { id: project.id },
      include: {
        client: {
          select: {
            id: true,
            name: true,
            company: true,
            email: true,
          },
        },
        invoice: true,
      },
    });
  });

  return updated;
}

async function updateProjectStatus(userId, projectId, status) {
  const existing = await prisma.project.findFirst({
    where: {
      id: projectId,
      userId,
    },
    select: { id: true },
  });

  if (!existing) {
    throw AppError.notFound('Project not found', ERROR_CODES.PROJECT_NOT_FOUND);
  }

  return prisma.project.update({
    where: { id: existing.id },
    data: { status },
    include: {
      client: {
        select: {
          id: true,
          name: true,
          company: true,
        },
      },
    },
  });
}

async function deleteProject(userId, projectId) {
  const existing = await prisma.project.findFirst({
    where: {
      id: projectId,
      userId,
    },
    include: {
      invoice: {
        include: {
          installments: {
            include: {
              payments: {
                where: { status: 'COMPLETED' },
                select: { id: true },
              },
            },
          },
        },
      },
    },
  });

  if (!existing) {
    throw AppError.notFound('Project not found', ERROR_CODES.PROJECT_NOT_FOUND);
  }

  const hasCompletedPayments = existing.invoice?.installments?.some(
    (inst) => inst.payments.length > 0
  );

  if (hasCompletedPayments) {
    throw AppError.conflict(
      'Cannot delete a project whose invoice already has completed payments',
      ERROR_CODES.PROJECT_HAS_PAYMENTS
    );
  }

  await prisma.project.delete({
    where: { id: existing.id },
  });
}

module.exports = {
  calculateInvoiceAmounts,
  validateAndBuildInstallments,
  createProject,
  listProjects,
  getProjectById,
  updateProject,
  updateProjectStatus,
  deleteProject,
};
