const asyncHandler = require('../../common/utils/async-handler');
const { sendSuccess } = require('../../common/utils/response');
const clientsService = require('./clients.service');

const createClient = asyncHandler(async (req, res) => {
  const client = await clientsService.createClient(req.user.id, req.body);

  return sendSuccess(res, {
    statusCode: 201,
    message: 'Client created successfully',
    data: client,
  });
});

const listClients = asyncHandler(async (req, res) => {
  const result = await clientsService.listClients(req.user.id, req.query);

  return sendSuccess(res, {
    statusCode: 200,
    message: 'Clients retrieved successfully',
    data: result.items,
    meta: result.meta,
  });
});

const getClientById = asyncHandler(async (req, res) => {
  const client = await clientsService.getClientById(req.user.id, req.params.id);

  return sendSuccess(res, {
    statusCode: 200,
    message: 'Client retrieved successfully',
    data: client,
  });
});

const updateClient = asyncHandler(async (req, res) => {
  const client = await clientsService.updateClient(req.user.id, req.params.id, req.body);

  return sendSuccess(res, {
    statusCode: 200,
    message: 'Client updated successfully',
    data: client,
  });
});

const deleteClient = asyncHandler(async (req, res) => {
  await clientsService.deleteClient(req.user.id, req.params.id);

  return sendSuccess(res, {
    statusCode: 200,
    message: 'Client deleted successfully',
  });
});

module.exports = {
  createClient,
  listClients,
  getClientById,
  updateClient,
  deleteClient,
};
