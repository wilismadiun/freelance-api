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
  centsToDecimalString,
  computeProgressPercent,
} = require('../../common/utils/money');
const { deriveBillingStatus } = require('../invoices/invoices.service');

/**
 * Recomputes installment and invoice statuses inside an active transaction
 * using only COMPLETED payments.
 */
async function syncInstallmentAndInvoiceStatuses(tx, invoiceId) {
  const invoice = await tx.invoice.findUnique({
    where: { id: invoiceId },
    include: {
      installments: {
        include: {
          payments: {
            where: { status: 'COMPLETED' },
            select: { amount: true },
          },
        },
      },
    },
  });

  if (!invoice) {
    return null;
  }

  let invoicePaidCents = 0;

  for (const inst of invoice.installments) {
    const instTotalCents = toCents(inst.amount);
    const instPaidCents = inst.payments.reduce((sum, p) => sum + toCents(p.amount), 0);
    invoicePaidCents += instPaidCents;

    const instStatus = deriveBillingStatus({
      paidCents: instPaidCents,
      totalCents: instTotalCents,
      dueDate: inst.dueDate,
    });

    if (inst.status !== instStatus) {
      await tx.paymentInstallment.update({
        where: { id: inst.id },
        data: { status: instStatus },
      });
    }
  }

  const invoiceTotalCents = toCents(invoice.total);
  const invoiceStatus = deriveBillingStatus({
    paidCents: invoicePaidCents,
    totalCents: invoiceTotalCents,
    dueDate: invoice.dueDate,
  });

  if (invoice.status !== invoiceStatus) {
    await tx.invoice.update({
      where: { id: invoice.id },
      data: { status: invoiceStatus },
    });
  }

  return {
    invoiceId: invoice.id,
    invoiceStatus,
    invoiceTotal: centsToDecimalString(invoiceTotalCents),
    invoicePaidAmount: centsToDecimalString(invoicePaidCents),
    invoiceRemainingAmount: centsToDecimalString(Math.max(0, invoiceTotalCents - invoicePaidCents)),
    paymentProgress: computeProgressPercent(invoicePaidCents, invoiceTotalCents),
  };
}

async function listPayments(userId, query) {
  const { page, limit, skip } = parsePagination(query);
  const orderBy = parseSorting(
    query,
    ['paymentDate', 'amount', 'status', 'createdAt', 'updatedAt'],
    'paymentDate',
    'desc'
  );

  const where = {
    installment: {
      invoice: {
        userId,
      },
    },
  };

  if (query.status) {
    where.status = query.status;
  }

  if (query.method) {
    where.method = query.method;
  }

  if (query.installmentId) {
    where.installmentId = query.installmentId;
  }

  if (query.invoiceId) {
    where.installment = {
      ...where.installment,
      invoiceId: query.invoiceId,
    };
  }

  const [payments, total] = await Promise.all([
    prisma.payment.findMany({
      where,
      skip,
      take: limit,
      orderBy,
      include: {
        installment: {
          select: {
            id: true,
            name: true,
            amount: true,
            status: true,
            invoice: {
              select: {
                id: true,
                invoiceNumber: true,
                total: true,
                status: true,
                client: {
                  select: { id: true, name: true, company: true },
                },
              },
            },
          },
        },
      },
    }),
    prisma.payment.count({ where }),
  ]);

  return {
    items: payments,
    meta: buildPaginationMeta({ page, limit, total }),
  };
}

async function getPaymentById(userId, paymentId) {
  const payment = await prisma.payment.findFirst({
    where: {
      id: paymentId,
      installment: {
        invoice: {
          userId,
        },
      },
    },
    include: {
      installment: {
        include: {
          invoice: {
            include: {
              client: {
                select: { id: true, name: true, company: true, email: true },
              },
              project: {
                select: { id: true, name: true },
              },
            },
          },
        },
      },
    },
  });

  if (!payment) {
    throw AppError.notFound('Payment not found', ERROR_CODES.PAYMENT_NOT_FOUND);
  }

  return payment;
}

async function createPayment(userId, data) {
  return prisma.$transaction(async (tx) => {
    const installment = await tx.paymentInstallment.findFirst({
      where: {
        id: data.installmentId,
        invoice: {
          userId,
        },
      },
      include: {
        payments: {
          where: { status: 'COMPLETED' },
          select: { id: true, amount: true },
        },
        invoice: {
          include: {
            installments: {
              include: {
                payments: {
                  where: { status: 'COMPLETED' },
                  select: { id: true, amount: true },
                },
              },
            },
          },
        },
      },
    });

    if (!installment) {
      throw AppError.notFound(
        'Payment installment not found or does not belong to the authenticated user',
        ERROR_CODES.INSTALLMENT_NOT_FOUND
      );
    }

    const amountCents = toCents(data.amount);

    if (data.status === 'COMPLETED') {
      const installmentPaidCents = installment.payments.reduce(
        (sum, p) => sum + toCents(p.amount),
        0
      );
      const installmentRemainingCents = toCents(installment.amount) - installmentPaidCents;

      if (amountCents > installmentRemainingCents) {
        throw AppError.badRequest(
          `Payment amount (${centsToDecimalString(amountCents)}) exceeds remaining installment balance (${centsToDecimalString(Math.max(0, installmentRemainingCents))})`,
          ERROR_CODES.OVERPAYMENT_NOT_ALLOWED
        );
      }

      const invoicePaidCents = installment.invoice.installments.reduce((acc, inst) => {
        const instPaid = inst.payments.reduce((s, p) => s + toCents(p.amount), 0);
        return acc + instPaid;
      }, 0);
      const invoiceRemainingCents = toCents(installment.invoice.total) - invoicePaidCents;

      if (amountCents > invoiceRemainingCents) {
        throw AppError.badRequest(
          `Payment amount (${centsToDecimalString(amountCents)}) exceeds remaining invoice balance (${centsToDecimalString(Math.max(0, invoiceRemainingCents))})`,
          ERROR_CODES.OVERPAYMENT_NOT_ALLOWED
        );
      }
    }

    const payment = await tx.payment.create({
      data: {
        installmentId: installment.id,
        amount: centsToDecimalString(amountCents),
        paymentDate: data.paymentDate ?? new Date(),
        method: data.method,
        reference: data.reference ?? null,
        status: data.status,
        notes: data.notes ?? null,
      },
    });

    const billingSummary = await syncInstallmentAndInvoiceStatuses(tx, installment.invoiceId);

    return {
      payment,
      billingSummary,
    };
  });
}

async function updatePayment(userId, paymentId, data) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.payment.findFirst({
      where: {
        id: paymentId,
        installment: {
          invoice: {
            userId,
          },
        },
      },
      include: {
        installment: {
          include: {
            payments: {
              where: { status: 'COMPLETED' },
              select: { id: true, amount: true },
            },
            invoice: {
              include: {
                installments: {
                  include: {
                    payments: {
                      where: { status: 'COMPLETED' },
                      select: { id: true, amount: true },
                    },
                  },
                },
              },
            },
          },
        },
      },
    });

    if (!existing) {
      throw AppError.notFound('Payment not found', ERROR_CODES.PAYMENT_NOT_FOUND);
    }

    const effectiveStatus = data.status ?? existing.status;
    const effectiveAmountCents =
      data.amount !== undefined ? toCents(data.amount) : toCents(existing.amount);

    if (effectiveStatus === 'COMPLETED') {
      const otherInstallmentPaidCents = existing.installment.payments.reduce((sum, p) => {
        return p.id === existing.id ? sum : sum + toCents(p.amount);
      }, 0);
      const installmentRemainingCents =
        toCents(existing.installment.amount) - otherInstallmentPaidCents;

      if (effectiveAmountCents > installmentRemainingCents) {
        throw AppError.badRequest(
          `Payment amount (${centsToDecimalString(effectiveAmountCents)}) exceeds remaining installment balance (${centsToDecimalString(Math.max(0, installmentRemainingCents))})`,
          ERROR_CODES.OVERPAYMENT_NOT_ALLOWED
        );
      }

      const otherInvoicePaidCents = existing.installment.invoice.installments.reduce((acc, inst) => {
        const instPaid = inst.payments.reduce((s, p) => {
          return p.id === existing.id ? s : s + toCents(p.amount);
        }, 0);
        return acc + instPaid;
      }, 0);
      const invoiceRemainingCents =
        toCents(existing.installment.invoice.total) - otherInvoicePaidCents;

      if (effectiveAmountCents > invoiceRemainingCents) {
        throw AppError.badRequest(
          `Payment amount (${centsToDecimalString(effectiveAmountCents)}) exceeds remaining invoice balance (${centsToDecimalString(Math.max(0, invoiceRemainingCents))})`,
          ERROR_CODES.OVERPAYMENT_NOT_ALLOWED
        );
      }
    }

    const updatePayload = {};
    if (data.amount !== undefined) {
      updatePayload.amount = centsToDecimalString(effectiveAmountCents);
    }
    if (data.paymentDate !== undefined) {
      updatePayload.paymentDate = data.paymentDate;
    }
    if (data.method !== undefined) {
      updatePayload.method = data.method;
    }
    if (data.reference !== undefined) {
      updatePayload.reference = data.reference;
    }
    if (data.status !== undefined) {
      updatePayload.status = data.status;
    }
    if (data.notes !== undefined) {
      updatePayload.notes = data.notes;
    }

    const updatedPayment = await tx.payment.update({
      where: { id: existing.id },
      data: updatePayload,
    });

    const billingSummary = await syncInstallmentAndInvoiceStatuses(
      tx,
      existing.installment.invoiceId
    );

    return {
      payment: updatedPayment,
      billingSummary,
    };
  });
}

module.exports = {
  syncInstallmentAndInvoiceStatuses,
  listPayments,
  getPaymentById,
  createPayment,
  updatePayment,
};
