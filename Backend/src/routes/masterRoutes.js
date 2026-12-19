import express from 'express';
import {
  getMasters,
  createMaster,
  updateMaster,
  toggleMasterStatus,
  deleteMaster
} from '../controllers/masterController.js';
import { protect, enforceUserPermissions, adminOnly } from '../middleware/authMiddleware.js';

const router = express.Router();

router.use(protect);

router.route('/')
  .get(getMasters)
  .post(adminOnly, createMaster);

router.route('/:id')
  .put(adminOnly, updateMaster)
  .delete(adminOnly, deleteMaster);

router.route('/:id/status')
  .patch(adminOnly, toggleMasterStatus);

export default router;
