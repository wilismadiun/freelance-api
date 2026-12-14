const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcrypt');

const prisma = new PrismaClient();

async function main() {
  console.log('Seeding FreelanceFlow database...');

  const saltRounds = Number(process.env.BCRYPT_SALT_ROUNDS) || 12;
  const hashedPassword = await bcrypt.hash('FreelanceFlow@2026!', saltRounds);

  // Create demo freelancer user
  const user = await prisma.user.upsert({
    where: { email: 'demo@freelanceflow.io' },
    update: {},
    create: {
      name: 'Alex Rivera',
      email: 'demo@freelanceflow.io',
      password: hashedPassword,
    },
  });

  // Check if clients already exist for idempotency
  const existingClients = await prisma.client.count({
    where: { userId: user.id },
  });

  if (existingClients > 0) {
    console.log('Seed data already exists for demo user. Skipping creation.');
    return;
  }

  await prisma.$transaction(async (tx) => {
    const client1 = await tx.client.create({
      data: {
        userId: user.id,
        name: 'Nadia Kusuma',
        email: 'nadia@nusantaratech.co.id',
        phone: '+62-812-3456-7890',
        company: 'PT Nusantara Digital',
        address: 'Jl. Jend. Sudirman Kav. 52-53, Jakarta Selatan',
        notes: 'Long-term SaaS product client.',
      },
    });

    const client2 = await tx.client.create({
      data: {
        userId: user.id,
        name: 'Marcus Chen',
        email: 'marcus@pacificventures.sg',
        phone: '+65-9123-4567',
        company: 'Pacific Ventures Pte Ltd',
        address: '10 Marina Boulevard, Singapore',
        notes: 'Prefers bi-weekly progress updates.',
      },
    });

    // Project 1 + Invoice + Items + Installments + Partial Payments (Rp10,000,000)
    const now = new Date();
    const inThirtyDays = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
    const inSevenDays = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

    const project1 = await tx.project.create({
      data: {
        userId: user.id,
        clientId: client1.id,
        name: 'E-Commerce Backend Revamp',
        description: 'Rebuild REST API with Node.js, PostgreSQL, and payment gateway integration.',
        status: 'IN_PROGRESS',
        startDate: now,
        deadline: inThirtyDays,
      },
    });

    const invoice1 = await tx.invoice.create({
      data: {
        userId: user.id,
        clientId: client1.id,
        projectId: project1.id,
        invoiceNumber: 'INV-2026-0001',
        issueDate: now,
        dueDate: inThirtyDays,
        subtotal: '10000000.00',
        tax: '0.00',
        discount: '0.00',
        total: '10000000.00',
        status: 'PARTIALLY_PAID',
        notes: '30% down payment upon kickoff, 70% upon UAT completion.',
        items: {
          create: [
            {
              description: 'Backend Architecture & API Development',
              quantity: '1.00',
              unitPrice: '7500000.00',
              subtotal: '7500000.00',
            },
            {
              description: 'Payment Gateway Integration & Deployment',
              quantity: '1.00',
              unitPrice: '2500000.00',
              subtotal: '2500000.00',
            },
          ],
        },
      },
    });

    const dpInstallment = await tx.paymentInstallment.create({
      data: {
        invoiceId: invoice1.id,
        name: 'Down Payment (30%)',
        amount: '3000000.00',
        dueDate: inSevenDays,
        status: 'PAID',
      },
    });

    await tx.paymentInstallment.create({
      data: {
        invoiceId: invoice1.id,
        name: 'Final Payment (70%)',
        amount: '7000000.00',
        dueDate: inThirtyDays,
        status: 'UNPAID',
      },
    });

    await tx.payment.createMany({
      data: [
        {
          installmentId: dpInstallment.id,
          amount: '1000000.00',
          paymentDate: now,
          method: 'BANK_TRANSFER',
          reference: 'TRF-BCA-001',
          status: 'COMPLETED',
          notes: 'First partial down payment transfer.',
        },
        {
          installmentId: dpInstallment.id,
          amount: '2000000.00',
          paymentDate: now,
          method: 'BANK_TRANSFER',
          reference: 'TRF-BCA-002',
          status: 'COMPLETED',
          notes: 'Remaining down payment settled.',
        },
      ],
    });

    // Project 2 + Unpaid Invoice
    const project2 = await tx.project.create({
      data: {
        userId: user.id,
        clientId: client2.id,
        name: 'Investor Portal MVP',
        description: 'Build investor reporting dashboard and document vault.',
        status: 'PLANNED',
        startDate: inSevenDays,
        deadline: new Date(now.getTime() + 45 * 24 * 60 * 60 * 1000),
      },
    });

    await tx.invoice.create({
      data: {
        userId: user.id,
        clientId: client2.id,
        projectId: project2.id,
        invoiceNumber: 'INV-2026-0002',
        issueDate: now,
        dueDate: inThirtyDays,
        subtotal: '5000000.00',
        tax: '500000.00',
        discount: '250000.00',
        total: '5250000.00',
        status: 'UNPAID',
        notes: 'Includes 10% tax and early-bird discount.',
        items: {
          create: [
            {
              description: 'Full-Stack Portal Sprint',
              quantity: '2.00',
              unitPrice: '2500000.00',
              subtotal: '5000000.00',
            },
          ],
        },
        installments: {
          create: [
            {
              name: 'Milestone 1 (50%)',
              amount: '2625000.00',
              dueDate: inSevenDays,
              status: 'UNPAID',
            },
            {
              name: 'Milestone 2 (50%)',
              amount: '2625000.00',
              dueDate: inThirtyDays,
              status: 'UNPAID',
            },
          ],
        },
      },
    });
  });

  console.log('Database seeded successfully!');
}

main()
  .catch((error) => {
    console.error('Error seeding database:', error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
