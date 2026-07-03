const db = require('../config/db');
const NetworkService = require('../utils/networkService');
const cache = require('./analyticsCacheService');
const auditLogSvc = require('./auditLogService');

const activeSyncJobs = new Set();

const LeetCodeRankingSearchService = {
  /**
   * Sync contest attendance for a specific LeetCode contest.
   * Fetches all pages, builds map, matches against students, and saves results.
   */
  async syncContestAttendance(contestSlug) {
    const slug = contestSlug.trim().toLowerCase();
    if (activeSyncJobs.has(slug)) {
      throw new Error(`A sync job for contest '${slug}' is already running.`);
    }

    activeSyncJobs.add(slug);
    const startTime = Date.now();
    let totalParticipants = 0;

    try {
      console.log(`[Ranking Search] Starting sync for contest: ${slug}`);

      console.log("Calling LeetCode API...");
      // 1. Fetch Page 1 to verify contest and get total count
      const page1Url = `https://leetcode.com/contest/api/ranking/${slug}/?pagination=1`;
      let page1Data;
      try {
        page1Data = await NetworkService.request(page1Url, {
          method: 'GET',
          useCurlTransport: true,
          retries: 3,
          backoffFactor: 1500
        });
      } catch (err) {
        console.error(`[Ranking Search] Failed to fetch page 1 for ${slug}:`, err.message);
        throw new Error(`Contest '${slug}' ranking is inaccessible or does not exist: ${err.message}`);
      }

      console.log("Received response");
      if (!page1Data || page1Data.user_num === undefined) {
        throw new Error(`Invalid response schema for contest '${slug}'`);
      }

      totalParticipants = page1Data.user_num;
      console.log("Participants:", totalParticipants);
      const totalPages = Math.ceil(totalParticipants / 25);
      console.log(`[Ranking Search] Contest: ${slug} | Participants: ${totalParticipants} | Total Pages: ${totalPages}`);

      // Print first 10 parsed participants
      if (page1Data.total_rank) {
        console.log("First 10 Parsed Participants:");
        page1Data.total_rank.slice(0, 10).forEach((item, index) => {
          console.log(`[${index + 1}] User: ${item.user_slug || item.username}, Rank: ${item.rank}, Score: ${item.score}, Finish Time: ${item.finish_time}`);
        });
      }

      // 2. Fetch all pages concurrently in rate-limited batches
      const participantMap = new Map(); // username (lower) -> ranking_details
      const concurrencyLimit = 15;
      const pages = Array.from({ length: totalPages }, (_, i) => i + 1);

      // Add page 1 data immediately
      if (page1Data.total_rank) {
        page1Data.total_rank.forEach(item => {
          const usernameKey = (item.user_slug || item.username || '').trim().toLowerCase();
          if (usernameKey) {
            participantMap.set(usernameKey, {
              rank: item.rank,
              score: item.score,
              finish_time: item.finish_time
            });
          }
        });
      }

      // Fetch remaining pages
      const remainingPages = pages.slice(1);
      for (let i = 0; i < remainingPages.length; i += concurrencyLimit) {
        const batch = remainingPages.slice(i, i + concurrencyLimit);
        await Promise.all(batch.map(async (page) => {
          try {
            const url = `https://leetcode.com/contest/api/ranking/${slug}/?pagination=${page}`;
            const pageData = await NetworkService.request(url, {
              method: 'GET',
              useCurlTransport: true,
              retries: 3,
              backoffFactor: 1500
            });
            if (pageData && pageData.total_rank) {
              pageData.total_rank.forEach(item => {
                const usernameKey = (item.user_slug || item.username || '').trim().toLowerCase();
                if (usernameKey) {
                  participantMap.set(usernameKey, {
                    rank: item.rank,
                    score: item.score,
                    finish_time: item.finish_time
                  });
                }
              });
            }
          } catch (err) {
            console.error(`[Ranking Search] Failed to fetch page ${page} for ${slug}:`, err.message);
          }
        }));
        // Small delay between batches to avoid hammering LeetCode
        await new Promise(resolve => setTimeout(resolve, 200));
      }

      console.log(`[Ranking Search] Finished fetching rankings for ${slug}. Total unique participants in map: ${participantMap.size}`);

      // 3. Ensure Contest exists in Contests table
      let contestId;
      let contestDate = new Date();
      const contestCheck = await db.query("SELECT contest_id, start_time FROM Contests WHERE slug = ?", [slug]);
      if (contestCheck.length > 0) {
        contestId = contestCheck[0].contest_id;
        contestDate = new Date(contestCheck[0].start_time);
      } else {
        // Insert new contest
        const contestType = slug.includes('biweekly') ? 'Biweekly' : 'Weekly';
        const match = slug.match(/contest-(\d+)/);
        const contestNumber = match ? parseInt(match[1], 10) : 0;
        const contestTitle = contestType + ' Contest ' + contestNumber;
        
        const insertRes = await db.query(
          "INSERT INTO Contests (title, slug, contest_type, contest_number, start_time) VALUES (?, ?, ?, ?, NOW())",
          [contestTitle, slug, contestType, contestNumber]
        );
        contestId = insertRes.insertId;
      }

      // 4. Retrieve all active students from database
      const students = await db.query("SELECT id, name, roll_no, department, section, academic_batch, leetcode_username FROM Users WHERE status = 'active'");
      
      let checkedCount = 0;
      let presentCount = 0;
      let absentCount = 0;
      let invalidUsernamesCount = 0;

      // 5. Match and upsert attendance in batches
      console.log("Writing database...");
      const batchSize = 100;
      for (let i = 0; i < students.length; i += batchSize) {
        const batch = students.slice(i, i + batchSize);
        await Promise.all(batch.map(async (student) => {
          checkedCount++;
          const rawUsername = student.leetcode_username;
          if (!rawUsername || !rawUsername.trim()) {
            invalidUsernamesCount++;
            return;
          }

          const cleanUsername = rawUsername.trim().toLowerCase();
          const match = participantMap.get(cleanUsername);

          let attendanceStatus = 'ABSENT';
          let rank = null;
          let score = null;
          let finishTime = null;

          if (match) {
            attendanceStatus = 'PRESENT';
            rank = match.rank;
            score = match.score;
            finishTime = match.finish_time;
            presentCount++;
          } else {
            absentCount++;
          }

          // A. Update custom contest_attendance table
          await db.query(`
            INSERT INTO contest_attendance (contest_slug, student_id, leetcode_username, attendance, \`rank\`, score, finish_time, synced_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, NOW())
            ON DUPLICATE KEY UPDATE
              leetcode_username = VALUES(leetcode_username),
              attendance = VALUES(attendance),
              \`rank\` = VALUES(\`rank\`),
              score = VALUES(score),
              finish_time = VALUES(finish_time),
              synced_at = NOW()
          `, [slug, student.id, rawUsername, attendanceStatus, rank, score, finishTime]);

          // B. Update primary AttendanceRecords table
          // Check if there is an existing manual override first to preserve it
          const overrideCheck = await db.query(
            "SELECT attendance_source FROM AttendanceRecords WHERE user_id = ? AND contest_id = ?",
            [student.id, contestId]
          );
          const hasOverride = overrideCheck.length > 0 && overrideCheck[0].attendance_source === 'MANUAL';

          if (!hasOverride) {
            await db.query(`
              INSERT INTO AttendanceRecords (user_id, contest_id, attendance_status, attendance_source, \`rank\`, score, remarks)
              VALUES (?, ?, ?, 'AUTO', ?, ?, ?)
              ON DUPLICATE KEY UPDATE
                attendance_status = VALUES(attendance_status),
                attendance_source = 'AUTO',
                \`rank\` = VALUES(\`rank\`),
                score = VALUES(score),
                remarks = VALUES(remarks)
            `, [student.id, contestId, attendanceStatus, rank, score, finishTime ? JSON.stringify({ finish_time: finishTime }) : null]);
          }
        }));
      }

      const syncDurationMs = Date.now() - startTime;
      console.log(`[Ranking Search] Sync Complete for ${slug}: Checked=${checkedCount}, Present=${presentCount}, Absent=${absentCount}, Invalid=${invalidUsernamesCount}, Duration=${syncDurationMs}ms`);

      // 6. Log in system audit log
      await auditLogSvc.log('LEETCODE_CONTEST_ATTENDANCE_SYNC', {
        actor: 'SYSTEM',
        targetType: 'contest_attendance_sync',
        targetId: slug,
        details: {
          contestSlug: slug,
          totalParticipants,
          totalStudentsChecked: checkedCount,
          presentCount,
          absentCount,
          invalidUsernamesCount,
          syncDurationMs
        }
      });

      // 7. Clear caches
      cache.invalidateAll();

      return {
        success: true,
        totalParticipants,
        totalStudentsChecked: checkedCount,
        presentCount,
        absentCount,
        invalidUsernames: invalidUsernamesCount,
        syncDurationMs
      };
    } finally {
      activeSyncJobs.delete(slug);
    }
  }
};

module.exports = LeetCodeRankingSearchService;
