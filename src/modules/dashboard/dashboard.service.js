const { prisma } = require('../../config/database');
const {
  toCents,
  centsToDecimalString,
  computeProgressPercent,
} = require('../../common/utils/money');
const { enrichInvoice } = require('../invoices/invoices.service');

async function getSummary(userId) {
  const [totalClients, projectCounts, invoices] = await Promise.all([
    prisma.client.count({ where: { userId } }),
    prisma.project.groupBy({
      by: ['status'],
      where: { userId },
      _count: { _all: true },
    }),
    prisma.invoice.findMany({
      where: { userId },
      select: {
        id: true,
        total: true,
        dueDate: true,
        status: true,
        installments: {
          select: {
            payments: {
              where: { status: 'COMPLETED' },
              select: { amount: true },
            },
          },
        },
      },
    }),
  ]);

  const projectsByStatus = {
    PLANNED: 0,
    IN_PROGRESS: 0,
    ON_HOLD: 0,
    COMPLETED: 0,
    CANCELLED: 0,
  };

  let totalProjects = 0;
  for (const row of projectCounts) {
    projectsByStatus[row.status] = row._count._all;
    totalProjects += row._count._all;
  }

  const invoicesByStatus = {
    UNPAID: 0,
    PARTIALLY_PAID: 0,
    PAID: 0,
    OVERDUE: 0,
  };

  let totalInvoicedCents = 0;
  let totalCollectedCents = 0;
  const now = new Date();

  for (const inv of invoices) {
    const invTotalCents = toCents(inv.total);
    const invPaidCents = inv.installments.reduce((acc, inst) => {
      return acc + inst.payments.reduce((pAcc, p) => pAcc + toCents(p.amount), 0);
    }, 0);

    totalInvoicedCents += invTotalCents;
    totalCollectedCents += invPaidCents;

    if (invPaidCents >= invTotalCents) {
      invoicesByStatus.PAID += 1;
    } else if (inv.dueDate && new Date(inv.dueDate) < now) {
      invoicesByStatus.OVERDUE += 1;
    } else if (invPaidCents > 0) {
      invoicesByStatus.PARTIALLY_PAID += 1;
    } else {
      invoicesByStatus.UNPAID += 1;
    }
  }

  const totalOutstandingCents = Math.max(0, totalInvoicedCents - totalCollectedCents);

  return {
    totalClients,
    totalProjects,
    projectsByStatus,
    totalInvoices: invoices.length,
    invoicesByStatus,
    totalInvoicedAmount: centsToDecimalString(totalInvoicedCents),
    totalCollectedAmount: centsToDecimalString(totalCollectedCents),
    totalOutstandingAmount: centsToDecimalString(totalOutstandingCents),
    collectionRate: computeProgressPercent(totalCollectedCents, totalInvoicedCents),
  };
}

async function getRevenue(userId, query = {}) {
  const months = Math.min(Math.max(Number.parseInt(query.months, 10) || 6, 1), 24);

  const startDate = new Date();
  startDate.setUTCDate(1);
  startDate.setUTCHours(0, 0, 0, 0);
  startDate.setUTCMonth(startDate.getUTCMonth() - (months - 1));

  const [completedPayments, invoices] = await Promise.all([
    prisma.payment.findMany({
      where: {
        status: 'COMPLETED',
        paymentDate: { gte: startDate },
        installment: {
          invoice: { userId },
        },
      },
      select: {
        amount: true,
        paymentDate: true,
      },
    }),
    prisma.invoice.findMany({
      where: {
        userId,
        issueDate: { gte: startDate },
      },
      select: {
        total: true,
        issueDate: true,
      },
    }),
  ]);

  const monthBuckets = new Map();
  const cursor = new Date(startDate);
  for (let i = 0; i < months; i += 1) {
    const key = `${cursor.getUTCFullYear()}-${String(cursor.getUTCMonth() + 1).padStart(2, '0')}`;
    monthBuckets.set(key, {
      month: key,
      collectedCents: 0,
      invoicedCents: 0,
      paymentCount: 0,
    });
    cursor.setUTCMonth(cursor.getUTCMonth() + 1);
  }

  for (const payment of completedPayments) {
    const dt = new Date(payment.paymentDate);
    const key = `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`;
    const bucket = monthBuckets.get(key);
    if (bucket) {
      bucket.collectedCents += toCents(payment.amount);
      bucket.paymentCount += 1;
    }
  }

  for (const inv of invoices) {
    const dt = new Date(inv.issueDate);
    const key = `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`;
    const bucket = monthBuckets.get(key);
    if (bucket) {
      bucket.invoicedCents += toCents(inv.total);
    }
  }

  let totalPeriodCollectedCents = 0;
  let totalPeriodInvoicedCents = 0;

  const series = Array.from(monthBuckets.values()).map((bucket) => {
    totalPeriodCollectedCents += bucket.collectedCents;
    totalPeriodInvoicedCents += bucket.invoicedCents;

    return {
      month: bucket.month,
      collectedAmount: centsToDecimalString(bucket.collectedCents),
      invoicedAmount: centsToDecimalString(bucket.invoicedCents),
      paymentCount: bucket.paymentCount,
    };
  });

  return {
    months,
    totalCollectedAmount: centsToDecimalString(totalPeriodCollectedCents),
    totalInvoicedAmount: centsToDecimalString(totalPeriodInvoicedCents),
    series,
  };
}

async function getRecentProjects(userId, query = {}) {
  const limit = Math.min(Math.max(Number.parseInt(query.limit, 10) || 5, 1), 20);

  const projects = await prisma.project.findMany({
    where: { userId },
    take: limit,
    orderBy: { createdAt: 'desc' },
    include: {
      client: {
        select: { id: true, name: true, company: true },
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
  });

  return projects.map((project) => ({
    ...project,
    invoice: project.invoice ? enrichInvoice(project.invoice) : null,
  }));
}

async function getRecentInvoices(userId, query = {}) {
  const limit = Math.min(Math.max(Number.parseInt(query.limit, 10) || 5, 1), 20);

  const invoices = await prisma.invoice.findMany({
    where: { userId },
    take: limit,
    orderBy: { createdAt: 'desc' },
    include: {
      client: {
        select: { id: true, name: true, company: true },
      },
      project: {
        select: { id: true, name: true, status: true },
      },
      installments: {
        include: {
          payments: {
            where: { status: 'COMPLETED' },
            select: { amount: true, status: true },
          },
        },
      },
    },
  });

  return invoices.map(enrichInvoice);
}

module.exports = {
  getSummary,
  getRevenue,
  getRecentProjects,
  getRecentInvoices,
};
