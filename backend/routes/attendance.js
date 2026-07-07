const express = require('express');
const router = express.Router();
const attendanceController = require('../controllers/attendanceController');
const leetcodeContestAttendanceController = require('../controllers/leetcodeContestAttendanceController');
const { authenticate, authorize } = require('../middlewares/authMiddleware');
const multer = require('multer');

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 } // 10MB limit
});

// Attendance routes
router.post('/upload', upload.single('file'), attendanceController.processContestUpload);
router.post('/override', attendanceController.overrideAttendance);
router.get('/matrix', attendanceController.getAttendanceMatrix);
router.get('/contest/:contestId', attendanceController.getContestAttendance);
router.get('/student/:studentId', attendanceController.getStudentAttendanceHistory);

// LeetCode Contest Ranking Search Attendance
router.post('/leetcode-sync', authenticate, authorize(['Super Admin']), leetcodeContestAttendanceController.syncContest);
router.get('/leetcode-stats', authenticate, authorize(['Super Admin', 'Faculty', 'HOD']), leetcodeContestAttendanceController.getStatsAndRecords);

module.exports = router;
