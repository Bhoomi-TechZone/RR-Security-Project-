import express from 'express';
import {
  getAnnouncements,
  createAnnouncement,
  updateAnnouncement,
  deleteAnnouncement
} from '../controllers/announcementController.js';
import { protect, adminOnly } from '../middleware/authMiddleware.js';

const router = express.Router();

router.use(protect);

router.route('/')
  .get(getAnnouncements)
  .post(adminOnly, createAnnouncement);

router.route('/:id')
  .put(adminOnly, updateAnnouncement)
  .delete(adminOnly, deleteAnnouncement);

export default router;
