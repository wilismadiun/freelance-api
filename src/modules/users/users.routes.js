const express = require('express');
const { authenticate } = require('../../common/middleware/auth.middleware');
const validate = require('../../common/middleware/validate.middleware');
const usersController = require('./users.controller');
const { updateProfileSchema, changePasswordSchema } = require('./users.validation');

const router = express.Router();

router.use(authenticate);

router.get('/me', usersController.getMe);
router.patch('/me', validate(updateProfileSchema), usersController.updateMe);
router.patch('/me/password', validate(changePasswordSchema), usersController.changePassword);

module.exports = router;
