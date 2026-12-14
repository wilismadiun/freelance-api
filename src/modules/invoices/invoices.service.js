const PDFDocument = require('pdfkit');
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
const { calculateInvoiceAmounts } = require('../projects/projects.service');

function deriveBillingStatus({ paidCents, totalCents, dueDate }) {
  if (paidCents >= totalCents) {
    return 'PAID';
  }
  if (dueDate && new Date(dueDate) < new Date()) {
    return 'OVERDUE';
  }
  if (paidCents > 0) {
    return 'PARTIALLY_PAID';
  }
  return 'UNPAID';
}

function enrichInvoice(invoice) {
  let invoicePaidCents = 0;

  const enrichedInstallments = (invoice.installments || []).map((inst) => {
    const instTotalCents = toCents(inst.amount);
    const instPaidCents = (inst.payments || []).reduce((sum, p) => {
      return p.status === 'COMPLETED' ? sum + toCents(p.amount) : sum;
    }, 0);
    invoicePaidCents += instPaidCents;

    const instRemainingCents = Math.max(0, instTotalCents - instPaidCents);
    return {
      ...inst,
      paidAmount: centsToDecimalString(instPaidCents),
      remainingAmount: centsToDecimalString(instRemainingCents),
      paymentProgress: computeProgressPercent(instPaidCents, instTotalCents),
      status: deriveBillingStatus({
        paidCents: instPaidCents,
        totalCents: instTotalCents,
        dueDate: inst.dueDate,
      }),
    };
  });

  const totalCents = toCents(invoice.total);
  const remainingCents = Math.max(0, totalCents - invoicePaidCents);

  return {
    ...invoice,
    status: deriveBillingStatus({
      paidCents: invoicePaidCents,
      totalCents,
      dueDate: invoice.dueDate,
    }),
    paidAmount: centsToDecimalString(invoicePaidCents),
    remainingAmount: centsToDecimalString(remainingCents),
    paymentProgress: computeProgressPercent(invoicePaidCents, totalCents),
    installments: enrichedInstallments,
  };
}

async function listInvoices(userId, query) {
  const { page, limit, skip } = parsePagination(query);
  const orderBy = parseSorting(
    query,
    ['invoiceNumber', 'issueDate', 'dueDate', 'total', 'status', 'createdAt', 'updatedAt'],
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

  if (query.projectId) {
    where.projectId = query.projectId;
  }

  if (query.search) {
    where.OR = [
      { invoiceNumber: { contains: query.search, mode: 'insensitive' } },
      { client: { name: { contains: query.search, mode: 'insensitive' } } },
      { project: { name: { contains: query.search, mode: 'insensitive' } } },
    ];
  }

  const [invoices, total] = await Promise.all([
    prisma.invoice.findMany({
      where,
      skip,
      take: limit,
      orderBy,
      include: {
        client: {
          select: { id: true, name: true, company: true, email: true },
        },
        project: {
          select: { id: true, name: true, status: true },
        },
        installments: {
          orderBy: { dueDate: 'asc' },
          include: {
            payments: {
              where: { status: 'COMPLETED' },
              select: { id: true, amount: true, status: true },
            },
          },
        },
      },
    }),
    prisma.invoice.count({ where }),
  ]);

  return {
    items: invoices.map(enrichInvoice),
    meta: buildPaginationMeta({ page, limit, total }),
  };
}

async function getInvoiceById(userId, invoiceId) {
  const invoice = await prisma.invoice.findFirst({
    where: {
      id: invoiceId,
      userId,
    },
    include: {
      user: {
        select: { id: true, name: true, email: true },
      },
      client: true,
      project: true,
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
  });

  if (!invoice) {
    throw AppError.notFound('Invoice not found', ERROR_CODES.INVOICE_NOT_FOUND);
  }

  return enrichInvoice(invoice);
}

async function updateInvoice(userId, invoiceId, data) {
  const updatedInvoice = await prisma.$transaction(async (tx) => {
    const existing = await tx.invoice.findFirst({
      where: {
        id: invoiceId,
        userId,
      },
      include: {
        items: true,
        installments: {
          include: {
            payments: true,
          },
        },
      },
    });

    if (!existing) {
      throw AppError.notFound('Invoice not found', ERROR_CODES.INVOICE_NOT_FOUND);
    }

    const effectiveTax = data.tax !== undefined ? data.tax : toNumber(existing.tax);
    const effectiveDiscount =
      data.discount !== undefined ? data.discount : toNumber(existing.discount);

    let computedItems = null;
    let subtotalCents;
    let taxCents;
    let discountCents;
    let totalCents;

    if (data.items) {
      const calc = calculateInvoiceAmounts({
        items: data.items,
        tax: effectiveTax,
        discount: effectiveDiscount,
      });
      computedItems = calc.computedItems;
      subtotalCents = calc.subtotalCents;
      taxCents = calc.taxCents;
      discountCents = calc.discountCents;
      totalCents = calc.totalCents;
    } else {
      subtotalCents = toCents(existing.subtotal);
      taxCents = toCents(effectiveTax);
      discountCents = toCents(effectiveDiscount);
      totalCents = subtotalCents + taxCents - discountCents;

      if (totalCents < 0) {
        throw AppError.badRequest(
          'Invoice discount cannot exceed subtotal plus tax',
          ERROR_CODES.INVALID_INVOICE_TOTAL
        );
      }
    }

    // Total paid across all completed payments on this invoice
    const existingPaidCents = existing.installments.reduce((acc, inst) => {
      const instPaid = inst.payments.reduce((pAcc, p) => {
        return p.status === 'COMPLETED' ? pAcc + toCents(p.amount) : pAcc;
      }, 0);
      return acc + instPaid;
    }, 0);

    if (totalCents < existingPaidCents) {
      throw AppError.badRequest(
        `Invoice total (${centsToDecimalString(totalCents)}) cannot be less than already completed payments (${centsToDecimalString(existingPaidCents)})`,
        ERROR_CODES.INVOICE_TOTAL_BELOW_PAID
      );
    }

    // Reconcile items if provided
    if (computedItems) {
      await tx.invoiceItem.deleteMany({
        where: { invoiceId: existing.id },
      });
      await tx.invoiceItem.createMany({
        data: computedItems.map((item) => ({
          invoiceId: existing.id,
          ...item,
        })),
      });
    }

    // Reconcile installments
    if (data.installments) {
      const existingMap = new Map(existing.installments.map((inst) => [inst.id, inst]));
      const keptIds = new Set();
      let installmentsSumCents = 0;

      for (const inputInst of data.installments) {
        const amountCents = toCents(inputInst.amount);
        if (amountCents <= 0) {
          throw AppError.badRequest(
            'Installment amount must be greater than 0',
            ERROR_CODES.INVALID_MONETARY_VALUE
          );
        }
        installmentsSumCents += amountCents;

        if (inputInst.id) {
          const prev = existingMap.get(inputInst.id);
          if (!prev) {
            throw AppError.notFound(
              `Installment ${inputInst.id} not found on this invoice`,
              ERROR_CODES.INSTALLMENT_NOT_FOUND
            );
          }
          const prevPaidCents = prev.payments.reduce((s, p) => {
            return p.status === 'COMPLETED' ? s + toCents(p.amount) : s;
          }, 0);
          if (amountCents < prevPaidCents) {
            throw AppError.badRequest(
              `Installment "${inputInst.name}" amount cannot be less than completed payments (${centsToDecimalString(prevPaidCents)})`,
              ERROR_CODES.INSTALLMENT_AMOUNT_BELOW_PAID
            );
          }
          keptIds.add(prev.id);
        }
      }

      if (installmentsSumCents !== totalCents) {
        throw AppError.badRequest(
          `Sum of payment installments (${centsToDecimalString(installmentsSumCents)}) must equal invoice total (${centsToDecimalString(totalCents)})`,
          ERROR_CODES.INVALID_INSTALLMENT_TOTAL
        );
      }

      // Ensure no existing installment with payments is removed
      for (const prev of existing.installments) {
        if (!keptIds.has(prev.id)) {
          if (prev.payments.length > 0) {
            throw AppError.conflict(
              `Cannot remove installment "${prev.name}" because it has recorded payments`,
              ERROR_CODES.INSTALLMENT_HAS_PAYMENTS
            );
          }
          await tx.paymentInstallment.delete({
            where: { id: prev.id },
          });
        }
      }

      // Apply updates and creates
      for (const inputInst of data.installments) {
        const amountCents = toCents(inputInst.amount);
        if (inputInst.id) {
          const prev = existingMap.get(inputInst.id);
          const prevPaidCents = prev.payments.reduce((s, p) => {
            return p.status === 'COMPLETED' ? s + toCents(p.amount) : s;
          }, 0);

          await tx.paymentInstallment.update({
            where: { id: prev.id },
            data: {
              name: inputInst.name,
              amount: centsToDecimalString(amountCents),
              dueDate: inputInst.dueDate,
              status: deriveBillingStatus({
                paidCents: prevPaidCents,
                totalCents: amountCents,
                dueDate: inputInst.dueDate,
              }),
            },
          });
        } else {
          await tx.paymentInstallment.create({
            data: {
              invoiceId: existing.id,
              name: inputInst.name,
              amount: centsToDecimalString(amountCents),
              dueDate: inputInst.dueDate,
              status: deriveBillingStatus({
                paidCents: 0,
                totalCents: amountCents,
                dueDate: inputInst.dueDate,
              }),
            },
          });
        }
      }
    } else {
      // If installments weren't replaced, validate existing installments still match total
      const existingInstallmentsSumCents = existing.installments.reduce(
        (s, inst) => s + toCents(inst.amount),
        0
      );
      if (existingInstallmentsSumCents !== totalCents) {
        throw AppError.badRequest(
          `Invoice total (${centsToDecimalString(totalCents)}) no longer matches existing payment installments (${centsToDecimalString(existingInstallmentsSumCents)}). Please provide updated installments.`,
          ERROR_CODES.INVALID_INSTALLMENT_TOTAL
        );
      }
    }

    const effectiveDueDate = data.dueDate ?? existing.dueDate;
    const newInvoiceStatus = deriveBillingStatus({
      paidCents: existingPaidCents,
      totalCents,
      dueDate: effectiveDueDate,
    });

    await tx.invoice.update({
      where: { id: existing.id },
      data: {
        issueDate: data.issueDate ?? existing.issueDate,
        dueDate: effectiveDueDate,
        subtotal: centsToDecimalString(subtotalCents),
        tax: centsToDecimalString(taxCents),
        discount: centsToDecimalString(discountCents),
        total: centsToDecimalString(totalCents),
        status: newInvoiceStatus,
        notes: data.notes !== undefined ? data.notes : existing.notes,
      },
    });

    return tx.invoice.findUnique({
      where: { id: existing.id },
      include: {
        client: true,
        project: true,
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
    });
  });

  return enrichInvoice(updatedInvoice);
}

function formatDate(dateValue) {
  if (!dateValue) {
    return '-';
  }
  return new Date(dateValue).toISOString().split('T')[0];
}

function formatCurrency(amount) {
  const num = toNumber(amount);
  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(num);
}

async function generateInvoicePdf(userId, invoiceId) {
  const invoice = await getInvoiceById(userId, invoiceId);

  const buffer = await new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 50 });
    const chunks = [];

    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    // Header
    doc.fontSize(22).font('Helvetica-Bold').text('INVOICE', { align: 'left' });
    doc.moveUp();
    doc.fontSize(11).font('Helvetica-Bold').text(invoice.invoiceNumber, { align: 'right' });
    doc.font('Helvetica').fontSize(10).text(`Status: ${invoice.status}`, { align: 'right' });
    doc.text(`Issue Date: ${formatDate(invoice.issueDate)}`, { align: 'right' });
    doc.text(`Due Date: ${formatDate(invoice.dueDate)}`, { align: 'right' });

    doc.moveDown(1.5);

    // From / Bill To
    doc.fontSize(10).font('Helvetica-Bold').text('From (Freelancer):');
    doc.font('Helvetica').text(invoice.user?.name || 'FreelanceFlow User');
    if (invoice.user?.email) {
      doc.text(invoice.user.email);
    }

    doc.moveDown(0.8);
    doc.font('Helvetica-Bold').text('Bill To:');
    doc.font('Helvetica').text(invoice.client?.name || '');
    if (invoice.client?.company) {
      doc.text(invoice.client.company);
    }
    if (invoice.client?.email) {
      doc.text(invoice.client.email);
    }
    if (invoice.client?.address) {
      doc.text(invoice.client.address);
    }

    doc.moveDown(0.8);
    doc.font('Helvetica-Bold').text(`Project: ${invoice.project?.name || '-'}`);
    doc.moveDown(1);

    // Items Table Header
    const tableTop = doc.y;
    doc.font('Helvetica-Bold').fontSize(10);
    doc.text('Description', 50, tableTop, { width: 240 });
    doc.text('Qty', 300, tableTop, { width: 50, align: 'right' });
    doc.text('Unit Price', 360, tableTop, { width: 90, align: 'right' });
    doc.text('Subtotal', 460, tableTop, { width: 85, align: 'right' });

    doc
      .moveTo(50, tableTop + 15)
      .lineTo(545, tableTop + 15)
      .strokeColor('#cccccc')
      .stroke();

    let y = tableTop + 24;
    doc.font('Helvetica').fontSize(9.5);

    for (const item of invoice.items) {
      if (y > 700) {
        doc.addPage();
        y = 50;
      }
      doc.text(item.description, 50, y, { width: 240 });
      doc.text(String(toNumber(item.quantity)), 300, y, { width: 50, align: 'right' });
      doc.text(formatCurrency(item.unitPrice), 360, y, { width: 90, align: 'right' });
      doc.text(formatCurrency(item.subtotal), 460, y, { width: 85, align: 'right' });
      y += 22;
    }

    doc
      .moveTo(50, y + 4)
      .lineTo(545, y + 4)
      .strokeColor('#cccccc')
      .stroke();
    y += 16;

    // Totals
    doc.font('Helvetica').fontSize(10);
    doc.text('Subtotal:', 360, y, { width: 90, align: 'right' });
    doc.text(formatCurrency(invoice.subtotal), 460, y, { width: 85, align: 'right' });
    y += 18;

    doc.text('Tax:', 360, y, { width: 90, align: 'right' });
    doc.text(formatCurrency(invoice.tax), 460, y, { width: 85, align: 'right' });
    y += 18;

    doc.text('Discount:', 360, y, { width: 90, align: 'right' });
    doc.text(`-${formatCurrency(invoice.discount)}`, 460, y, { width: 85, align: 'right' });
    y += 20;

    doc.font('Helvetica-Bold').fontSize(11);
    doc.text('Total:', 360, y, { width: 90, align: 'right' });
    doc.text(formatCurrency(invoice.total), 460, y, { width: 85, align: 'right' });
    y += 18;

    doc.font('Helvetica').fontSize(10);
    doc.text('Paid:', 360, y, { width: 90, align: 'right' });
    doc.text(formatCurrency(invoice.paidAmount), 460, y, { width: 85, align: 'right' });
    y += 18;

    doc.font('Helvetica-Bold');
    doc.text('Balance Due:', 360, y, { width: 90, align: 'right' });
    doc.text(formatCurrency(invoice.remainingAmount), 460, y, { width: 85, align: 'right' });
    y += 28;

    // Installments summary
    if (invoice.installments.length > 0) {
      doc.font('Helvetica-Bold').fontSize(10.5).text('Payment Installments', 50, y);
      y += 18;
      doc.font('Helvetica').fontSize(9.5);
      for (const inst of invoice.installments) {
        doc.text(
          `${inst.name} (Due: ${formatDate(inst.dueDate)}) - ${formatCurrency(inst.amount)} | Paid: ${formatCurrency(inst.paidAmount)} | Status: ${inst.status}`,
          50,
          y
        );
        y += 16;
      }
    }

    if (invoice.notes) {
      y += 14;
      doc.font('Helvetica-Bold').fontSize(10).text('Notes:', 50, y);
      y += 15;
      doc.font('Helvetica').fontSize(9.5).text(invoice.notes, 50, y, { width: 495 });
    }

    doc.end();
  });

  return {
    buffer,
    filename: `${invoice.invoiceNumber}.pdf`,
  };
}

module.exports = {
  deriveBillingStatus,
  enrichInvoice,
  listInvoices,
  getInvoiceById,
  updateInvoice,
  generateInvoicePdf,
};
