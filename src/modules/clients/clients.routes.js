const express = require('express');
const { authenticate } = require('../../common/middleware/auth.middleware');
const validate = require('../../common/middleware/validate.middleware');
const clientsController = require('./clients.controller');
const {
  createClientSchema,
  updateClientSchema,
  clientIdParamSchema,
  listClientsQuerySchema,
} = require('./clients.validation');

const router = express.Router();

router.use(authenticate);

router.post('/', validate(createClientSchema), clientsController.createClient);
router.get('/', validate(listClientsQuerySchema), clientsController.listClients);
router.get('/:id', validate(clientIdParamSchema), clientsController.getClientById);
router.patch('/:id', validate(updateClientSchema), clientsController.updateClient);
router.delete('/:id', validate(clientIdParamSchema), clientsController.deleteClient);

module.exports = router;
