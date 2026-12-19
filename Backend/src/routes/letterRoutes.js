import express from 'express';
import {
  getLetters,
  getLetterById,
  createLetter,
  updateLetter,
  deleteLetter,
  getLetterTemplates,
  saveLetterTemplate,
  deleteLetterTemplate
} from '../controllers/letterController.js';
import { protect, adminOnly, enforceUserPermissions } from '../middleware/authMiddleware.js';

const router = express.Router();

router.use(protect);
router.use(enforceUserPermissions('letter_management'));

router.route('/')
  .get(getLetters)
  .post(adminOnly, createLetter);

router.route('/templates')
  .get(getLetterTemplates)
  .post(adminOnly, saveLetterTemplate);

router.route('/templates/:letterType')
  .delete(adminOnly, deleteLetterTemplate);

router.route('/:id')
  .get(getLetterById)
  .put(adminOnly, updateLetter)
  .delete(adminOnly, deleteLetter);

export default router;
