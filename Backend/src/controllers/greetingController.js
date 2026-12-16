import mongoose from 'mongoose';
import Company from '../models/companyModel.js';
import {
  DEFAULT_GREETINGS_CONFIG,
  DEFAULT_GREETINGS_SCHEDULE,
  resolveIanaTimezone,
  getZonedNowParts,
  getUpcomingCelebrations,
  dispatchGreetingsForCompany
} from '../services/greetingService.js';
import { getDynamicEmailConfig } from '../services/emailService.js';

const isMasterRRUser = (user) => {
  if (!user || !user.email) return false;
  const email = String(user.email).toLowerCase();
  return (
    email === 'rrsecurity@gmail.com' ||
    email === 'admin@rrsecurity.com' ||
    email.includes('rrsecurity')
  );
};

/**
 * Resolve target company strictly scoped for tenant isolation
 */
const resolveCompany = async (req, candidateCompanyId = null) => {
  const user = req.user;
  const requestedId = req.headers['x-company-id'] || candidateCompanyId || '';
  const targetCompanyId = isMasterRRUser(user)
    ? (requestedId || user?.companyId || '')
    : (user?.companyId || requestedId || '');

  if (targetCompanyId) {
    const isObjectId = mongoose.isValidObjectId(targetCompanyId);
    const found = await Company.findOne({
      $or: [
        { companyId: targetCompanyId },
        ...(isObjectId ? [{ _id: targetCompanyId }] : [])
      ]
    });
    if (found) return found;
  }

  const adminEmail = user?.email || '';
  if (adminEmail) {
    const adminComp = await Company.findOne({
      adminEmail: adminEmail.toLowerCase(),
      status: 'Active'
    }).sort({ isDefault: -1, createdAt: 1 });
    if (adminComp) return adminComp;
  }

  if (isMasterRRUser(user)) {
    return await Company.findOne({ status: 'Active' }).sort({ isDefault: -1, createdAt: 1 });
  }
  return null;
};

const sanitizeSchedule = (input, company) => {
  const obj = input || {};
  const rawTime = String(obj.sendTime || '').trim();
  const sendTime = /^\d{2}:\d{2}$/.test(rawTime) ? rawTime : DEFAULT_GREETINGS_SCHEDULE.sendTime;
  const timezone = resolveIanaTimezone(
    obj.timezone || company?.timeZone || DEFAULT_GREETINGS_SCHEDULE.timezone
  );
  return {
    autoSendEnabled:
      obj.autoSendEnabled !== undefined
        ? Boolean(obj.autoSendEnabled)
        : DEFAULT_GREETINGS_SCHEDULE.autoSendEnabled,
    sendTime,
    timezone
  };
};

/**
 * Sanitize greeting template entry
 */
const sanitizeGreeting = (input, defKey) => {
  const def = DEFAULT_GREETINGS_CONFIG[defKey] || {};
  const obj = input || {};
  return {
    enabled: obj.enabled !== undefined ? Boolean(obj.enabled) : def.enabled,
    sendCopyToManagers: obj.sendCopyToManagers !== undefined ? Boolean(obj.sendCopyToManagers) : def.sendCopyToManagers,
    postOnFeed: obj.postOnFeed !== undefined ? Boolean(obj.postOnFeed) : def.postOnFeed,
    sticker: obj.sticker !== undefined ? String(obj.sticker) : def.sticker,
    subject: obj.subject !== undefined ? String(obj.subject) : def.subject,
    message: obj.message !== undefined ? String(obj.message) : def.message
  };
};

/**
 * @desc    Get dynamic greetings configuration and upcoming celebrations for active company
 * @route   GET /api/greetings
 * @access  Private (Admin / HR)
 */
export const getGreetingsConfig = async (req, res) => {
  try {
    const company = await resolveCompany(req, req.query.companyId);
    if (!company) {
      return res.status(404).json({
        success: false,
        message: 'No active company found to load greetings configuration.'
      });
    }

    const savedConfig = company.preferences?.greetingsConfig || {};
    const mergedConfig = {
      birthday: sanitizeGreeting(savedConfig.birthday, 'birthday'),
      workAnniversary: sanitizeGreeting(savedConfig.workAnniversary, 'workAnniversary'),
      weddingAnniversary: sanitizeGreeting(savedConfig.weddingAnniversary, 'weddingAnniversary'),
      newJoining: sanitizeGreeting(savedConfig.newJoining, 'newJoining'),
      schedule: sanitizeSchedule(savedConfig.schedule, company)
    };

    // Calculate upcoming celebrations for this company
    const activeCompanyId = company.companyId || String(company._id);
    const upcomingEvents = await getUpcomingCelebrations([activeCompanyId, String(company._id)], 30);

    // Check if company has isolated email credentials configured
    const emailConfig = await getDynamicEmailConfig(activeCompanyId);

    return res.status(200).json({
      success: true,
      companyId: activeCompanyId,
      companyName: company.name || company.companyName || 'Company',
      emailConfigured: emailConfig.isConfigured,
      senderEmail: emailConfig.fromEmail || emailConfig.user || '',
      config: mergedConfig,
      lastAutoSentDate: company.preferences?.greetingsLastAutoSentDate || '',
      lastAutoSentAt: company.preferences?.greetingsLastAutoSentAt || null,
      upcomingEvents
    });
  } catch (error) {
    console.error('[GreetingController] Error fetching greetings config:', error);
    return res.status(500).json({
      success: false,
      message: error.message || 'Failed to fetch greetings configuration.'
    });
  }
};

/**
 * @desc    Save greetings configuration per isolated company
 * @route   PUT /api/greetings
 * @access  Private (Admin / HR)
 */
export const updateGreetingsConfig = async (req, res) => {
  try {
    const company = await resolveCompany(req, req.body.companyId);
    if (!company) {
      return res.status(404).json({
        success: false,
        message: 'Target company not found to save greetings configuration.'
      });
    }

    const { birthday, workAnniversary, weddingAnniversary, newJoining, schedule } = req.body;
    const prevSchedule = company.preferences?.greetingsConfig?.schedule || {};
    const mergedSchedule = sanitizeSchedule(
      schedule || prevSchedule,
      company
    );

    const newGreetingsConfig = {
      birthday: sanitizeGreeting(birthday, 'birthday'),
      workAnniversary: sanitizeGreeting(workAnniversary, 'workAnniversary'),
      weddingAnniversary: sanitizeGreeting(weddingAnniversary, 'weddingAnniversary'),
      newJoining: sanitizeGreeting(newJoining, 'newJoining'),
      schedule: mergedSchedule
    };

    const updateSet = {
      'preferences.greetingsConfig': newGreetingsConfig
    };

    // If admin updates sendTime to a future time today (or re-enables auto-send for a future time today),
    // allow the scheduler to run at that new configured time today.
    if (schedule && mergedSchedule.autoSendEnabled) {
      const nowParts = getZonedNowParts(mergedSchedule.timezone);
      const lastSentDate = company.preferences?.greetingsLastAutoSentDate || '';
      if (
        lastSentDate === nowParts.isoDate &&
        mergedSchedule.sendTime > nowParts.hhmm &&
        (mergedSchedule.sendTime !== prevSchedule.sendTime || prevSchedule.autoSendEnabled === false)
      ) {
        updateSet['preferences.greetingsLastAutoSentDate'] = '';
      }
    }

    await Company.updateOne(
      { _id: company._id },
      { $set: updateSet }
    );

    return res.status(200).json({
      success: true,
      message: 'Greetings configuration saved successfully for ' + (company.name || 'this company') + '.',
      config: newGreetingsConfig
    });
  } catch (error) {
    console.error('[GreetingController] Error updating greetings config:', error);
    return res.status(500).json({
      success: false,
      message: error.message || 'Failed to save greetings configuration.'
    });
  }
};

/**
 * @desc    Trigger immediate greetings dispatch check for today
 * @route   POST /api/greetings/dispatch
 * @access  Private (Admin / HR)
 */
export const triggerGreetingsDispatch = async (req, res) => {
  try {
    const force = Boolean(req.body.force);

    const company = await resolveCompany(req, req.body.companyId);
    if (!company) {
      return res.status(404).json({
        success: false,
        message: 'Target company not found.'
      });
    }

    const result = await dispatchGreetingsForCompany(company, { force });

    return res.status(200).json({
      success: true,
      message: `Greetings dispatch completed: ${result.birthdaySentCount} birthday email(s), ${result.anniversarySentCount} work anniversary email(s), ${result.weddingSentCount || 0} wedding anniversary email(s), ${result.newJoiningSentCount || 0} new joining email(s), ${result.managerCopiesSent || 0} manager copy email(s), ${result.feedPostsCreated || 0} feed post(s), ${result.notificationsCreated} panel notification(s).`,
      result
    });
  } catch (error) {
    console.error('[GreetingController] Error triggering greetings dispatch:', error);
    return res.status(500).json({
      success: false,
      message: error.message || 'Failed to dispatch greetings.'
    });
  }
};
