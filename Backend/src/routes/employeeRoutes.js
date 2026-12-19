import express from 'express';
import {
  getEmployees,
  getEmployeeById,
  getEmployeeDocuments,
  createEmployee,
  updateEmployee,
  deleteEmployee,
  sendEmployeeCredentials,
  sendDirectEmployeeCredentials,
  bulkImportEmployees,
  getEmployeeActivityLogs,
} from '../controllers/employeeController.js';
import { protect, adminOnly, enforceUserPermissions } from '../middleware/authMiddleware.js';

const router = express.Router();

// Protected with JWT auth
router.use(protect);
router.use(enforceUserPermissions('employees'));

router.route('/')
  .get(getEmployees)
  .post(adminOnly, createEmployee);

router.post('/bulk-import', adminOnly, bulkImportEmployees);
router.post('/send-credentials-direct', adminOnly, sendDirectEmployeeCredentials);

router.route('/:id')
  .get(getEmployeeById)
  .put(adminOnly, updateEmployee)
  .delete(adminOnly, deleteEmployee);

router.get('/:id/documents', getEmployeeDocuments);
router.get('/:id/activity-logs', getEmployeeActivityLogs);

router.post('/:id/send-credentials', adminOnly, sendEmployeeCredentials);

export default router;
