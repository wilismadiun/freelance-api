const express = require('express');
const { authenticate } = require('../../common/middleware/auth.middleware');
const validate = require('../../common/middleware/validate.middleware');
const projectsController = require('./projects.controller');
const {
  createProjectSchema,
  updateProjectSchema,
  updateProjectStatusSchema,
  projectIdParamSchema,
  listProjectsQuerySchema,
} = require('./projects.validation');

const router = express.Router();

router.use(authenticate);

router.post('/', validate(createProjectSchema), projectsController.createProject);
router.get('/', validate(listProjectsQuerySchema), projectsController.listProjects);
router.get('/:id', validate(projectIdParamSchema), projectsController.getProjectById);
router.patch('/:id', validate(updateProjectSchema), projectsController.updateProject);
router.patch(
  '/:id/status',
  validate(updateProjectStatusSchema),
  projectsController.updateProjectStatus
);
router.delete('/:id', validate(projectIdParamSchema), projectsController.deleteProject);

module.exports = router;
