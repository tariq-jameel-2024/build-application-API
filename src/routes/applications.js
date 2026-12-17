import { Router } from 'express';

/**
 * Builds the Express router for `/applications` endpoints.
 */
export function createApplicationsRouter(applicationService) {
  const router = Router();

  router.post('/', async (req, res) => {
    const created = await applicationService.createApplication(req.body);
    res.status(201).json(created);
  });

  router.get('/', async (req, res) => {
    const result = await applicationService.listApplications(req.query);
    res.status(200).json(result);
  });

  router.get('/:id', async (req, res) => {
    const record = await applicationService.getApplicationById(req.params.id);
    res.status(200).json(record);
  });

  router.get('/:id/status', async (req, res) => {
    const statusPayload = await applicationService.getApplicationStatus(req.params.id);
    res.status(200).json(statusPayload);
  });

  router.patch('/:id/status', async (req, res) => {
    const updated = await applicationService.updateApplicationStatus(req.params.id, req.body);
    res.status(200).json(updated);
  });

  return router;
}
