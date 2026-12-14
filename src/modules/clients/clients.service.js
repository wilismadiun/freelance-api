const { prisma } = require('../../config/database');
const AppError = require('../../common/errors/app-error');
const ERROR_CODES = require('../../common/errors/error-codes');
const {
  parsePagination,
  buildPaginationMeta,
  parseSorting,
} = require('../../common/utils/pagination');

async function createClient(userId, data) {
  return prisma.client.create({
    data: {
      userId,
      name: data.name,
      email: data.email ?? null,
      phone: data.phone ?? null,
      company: data.company ?? null,
      address: data.address ?? null,
      notes: data.notes ?? null,
    },
  });
}

async function listClients(userId, query) {
  const { page, limit, skip } = parsePagination(query);
  const orderBy = parseSorting(
    query,
    ['name', 'company', 'createdAt', 'updatedAt'],
    'createdAt',
    'desc'
  );

  const where = {
    userId,
  };

  if (query.search) {
    where.OR = [
      { name: { contains: query.search, mode: 'insensitive' } },
      { email: { contains: query.search, mode: 'insensitive' } },
      { company: { contains: query.search, mode: 'insensitive' } },
    ];
  }

  const [clients, total] = await Promise.all([
    prisma.client.findMany({
      where,
      skip,
      take: limit,
      orderBy,
      include: {
        _count: {
          select: {
            projects: true,
            invoices: true,
          },
        },
      },
    }),
    prisma.client.count({ where }),
  ]);

  return {
    items: clients,
    meta: buildPaginationMeta({ page, limit, total }),
  };
}

async function getClientById(userId, clientId) {
  const client = await prisma.client.findFirst({
    where: {
      id: clientId,
      userId,
    },
    include: {
      _count: {
        select: {
          projects: true,
          invoices: true,
        },
      },
    },
  });

  if (!client) {
    throw AppError.notFound('Client not found', ERROR_CODES.CLIENT_NOT_FOUND);
  }

  return client;
}

async function updateClient(userId, clientId, data) {
  const existing = await prisma.client.findFirst({
    where: {
      id: clientId,
      userId,
    },
    select: { id: true },
  });

  if (!existing) {
    throw AppError.notFound('Client not found', ERROR_CODES.CLIENT_NOT_FOUND);
  }

  return prisma.client.update({
    where: { id: existing.id },
    data,
  });
}

async function deleteClient(userId, clientId) {
  const existing = await prisma.client.findFirst({
    where: {
      id: clientId,
      userId,
    },
    include: {
      _count: {
        select: {
          projects: true,
          invoices: true,
        },
      },
    },
  });

  if (!existing) {
    throw AppError.notFound('Client not found', ERROR_CODES.CLIENT_NOT_FOUND);
  }

  if (existing._count.projects > 0 || existing._count.invoices > 0) {
    throw AppError.conflict(
      'Cannot delete client with existing projects or invoices',
      ERROR_CODES.CLIENT_HAS_PROJECTS
    );
  }

  await prisma.client.delete({
    where: { id: existing.id },
  });
}

module.exports = {
  createClient,
  listClients,
  getClientById,
  updateClient,
  deleteClient,
};
