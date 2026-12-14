const asyncHandler = require('../../common/utils/async-handler');
const { sendSuccess } = require('../../common/utils/response');
const projectsService = require('./projects.service');

const createProject = asyncHandler(async (req, res) => {
  const project = await projectsService.createProject(req.user.id, req.body);

  return sendSuccess(res, {
    statusCode: 201,
    message: 'Project and invoice created successfully',
    data: project,
  });
});

const listProjects = asyncHandler(async (req, res) => {
  const result = await projectsService.listProjects(req.user.id, req.query);

  return sendSuccess(res, {
    statusCode: 200,
    message: 'Projects retrieved successfully',
    data: result.items,
    meta: result.meta,
  });
});

const getProjectById = asyncHandler(async (req, res) => {
  const project = await projectsService.getProjectById(req.user.id, req.params.id);

  return sendSuccess(res, {
    statusCode: 200,
    message: 'Project retrieved successfully',
    data: project,
  });
});

const updateProject = asyncHandler(async (req, res) => {
  const project = await projectsService.updateProject(req.user.id, req.params.id, req.body);

  return sendSuccess(res, {
    statusCode: 200,
    message: 'Project updated successfully',
    data: project,
  });
});

const updateProjectStatus = asyncHandler(async (req, res) => {
  const project = await projectsService.updateProjectStatus(
    req.user.id,
    req.params.id,
    req.body.status
  );

  return sendSuccess(res, {
    statusCode: 200,
    message: 'Project status updated successfully',
    data: project,
  });
});

const deleteProject = asyncHandler(async (req, res) => {
  await projectsService.deleteProject(req.user.id, req.params.id);

  return sendSuccess(res, {
    statusCode: 200,
    message: 'Project deleted successfully',
  });
});

module.exports = {
  createProject,
  listProjects,
  getProjectById,
  updateProject,
  updateProjectStatus,
  deleteProject,
};
