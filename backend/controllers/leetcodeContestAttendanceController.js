const db = require('../config/db');
const LeetCodeRankingSearchService = require('../services/leetcodeRankingSearchService');

/**
 * Controller to handle LeetCode Contest Ranking Search Attendance actions
 */
const LeetCodeContestAttendanceController = {
  /**
   * Post endpoint to trigger contest synchronization
   */
  async syncContest(req, res) {
    console.log("Attendance sync endpoint reached");
    const { contestSlug } = req.body;
    if (!contestSlug || typeof contestSlug !== 'string' || !contestSlug.trim()) {
      return res.status(400).json({ success: false, message: 'LeetCode contest slug is required.' });
    }

    const slug = contestSlug.trim().toLowerCase();
    console.log("Contest Slug:", slug);
    console.log("Starting sync...");
    console.log("Calling ranking service...");

    try {
      const result = await LeetCodeRankingSearchService.syncContestAttendance(slug);
      console.log("Ranking service completed.");
      console.log("Returning response...");
      return res.json({
        success: true,
        message: `Successfully synchronized attendance for contest '${slug}'!`,
        data: result
      });
    } catch (error) {
      console.error(`[Contest Sync Controller Error]:`, error);
      
      let stage = 'Unknown';
      const errorMsg = error.message || 'Unknown error occurred.';
      
      if (errorMsg.includes('database') || errorMsg.includes('SQL') || errorMsg.includes('ER_') || errorMsg.includes('query')) {
        stage = 'Database';
      } else if (errorMsg.includes('parse') || errorMsg.includes('JSON') || errorMsg.includes('Unexpected token')) {
        stage = 'Ranking Parser';
      } else if (errorMsg.includes('ranking is inaccessible') || errorMsg.includes('Network') || errorMsg.includes('curl') || errorMsg.includes('HTTP')) {
        stage = 'LeetCode API';
      } else if (errorMsg.includes('already running')) {
        stage = 'Concurrency Lock';
      }
      
      return res.status(500).json({
        success: false,
        stage: stage,
        error: errorMsg,
        stack: error.stack,
        contestSlug: slug,
        message: `[${stage} Error] ${errorMsg}`
      });
    }
  },

  /**
   * Get endpoint to retrieve contest attendance list and dashboard statistics
   */
  async getStatsAndRecords(req, res) {
    const { contestSlug, department, batch, section } = req.query;

    if (!contestSlug || typeof contestSlug !== 'string' || !contestSlug.trim()) {
      return res.status(400).json({ success: false, message: 'contestSlug parameter is required.' });
    }

    const slug = contestSlug.trim().toLowerCase();

    try {
      // 1. Get total active students matching filters
      let studentQuery = "SELECT COUNT(*) as total FROM Users WHERE status = 'active'";
      const studentParams = [];

      if (department) {
        studentQuery += " AND department = ?";
        studentParams.push(department);
      }
      if (batch) {
        studentQuery += " AND academic_batch = ?";
        studentParams.push(batch);
      }
      if (section) {
        studentQuery += " AND section = ?";
        studentParams.push(section);
      }

      const totalResult = await db.query(studentQuery, studentParams);
      const totalRegistered = totalResult[0]?.total || 0;

      // 2. Fetch last sync time for this contest
      const lastSyncResult = await db.query(
        "SELECT MAX(synced_at) as last_sync FROM contest_attendance WHERE contest_slug = ?",
        [slug]
      );
      const lastSyncTime = lastSyncResult[0]?.last_sync || null;

      // 3. Fetch present, absent statistics for this contest matching filters
      let statsQuery = `
        SELECT 
          COALESCE(SUM(CASE WHEN ca.attendance = 'PRESENT' THEN 1 ELSE 0 END), 0) as present,
          COALESCE(SUM(CASE WHEN ca.attendance = 'ABSENT' THEN 1 ELSE 0 END), 0) as absent
        FROM contest_attendance ca
        JOIN Users u ON ca.student_id = u.id
        WHERE ca.contest_slug = ? AND u.status = 'active'
      `;
      const statsParams = [slug];

      if (department) {
        statsQuery += " AND u.department = ?";
        statsParams.push(department);
      }
      if (batch) {
        statsQuery += " AND u.academic_batch = ?";
        statsParams.push(batch);
      }
      if (section) {
        statsQuery += " AND u.section = ?";
        statsParams.push(section);
      }

      const statsResult = await db.query(statsQuery, statsParams);
      const presentCount = statsResult[0]?.present || 0;
      const absentCount = statsResult[0]?.absent || 0;

      // If zero sync records exist yet for this contest, present is 0, absent is totalRegistered
      const actualPresent = lastSyncTime ? parseInt(presentCount, 10) : 0;
      const actualAbsent = lastSyncTime ? parseInt(absentCount, 10) : totalRegistered;
      const attendancePercentage = totalRegistered > 0 
        ? Math.round((actualPresent / totalRegistered) * 100) 
        : 0;

      // 4. Retrieve complete individual records matching filters
      let recordsQuery = `
        SELECT 
          ca.id,
          ca.contest_slug,
          ca.student_id,
          ca.leetcode_username,
          ca.attendance,
          ca.rank,
          ca.score,
          ca.finish_time,
          ca.synced_at,
          u.name as student_name,
          u.roll_no,
          u.department,
          u.section,
          u.academic_batch
        FROM contest_attendance ca
        JOIN Users u ON ca.student_id = u.id
        WHERE ca.contest_slug = ? AND u.status = 'active'
      `;
      const recordsParams = [slug];

      if (department) {
        recordsQuery += " AND u.department = ?";
        recordsParams.push(department);
      }
      if (batch) {
        recordsQuery += " AND u.academic_batch = ?";
        recordsParams.push(batch);
      }
      if (section) {
        recordsQuery += " AND u.section = ?";
        recordsParams.push(section);
      }

      recordsQuery += " ORDER BY ca.attendance DESC, ca.rank ASC, u.name ASC";
      const records = await db.query(recordsQuery, recordsParams);

      return res.json({
        success: true,
        stats: {
          totalRegistered,
          present: actualPresent,
          absent: actualAbsent,
          attendancePercentage,
          syncStatus: lastSyncTime ? 'Synced' : 'Never Synced',
          lastSyncTime
        },
        records: records || []
      });
    } catch (error) {
      console.error(`[Contest Records Fetch Error]:`, error);
      return res.status(500).json({
        success: false,
        message: 'Failed to retrieve contest attendance records.'
      });
    }
  }
};

module.exports = LeetCodeContestAttendanceController;
