/**
 * Health Controller
 * Stellt Health-Check Endpoint bereit
 */

/**
 * GET /api/health
 * Prüft ob der Server läuft
 */
export const healthCheck = (req, res) => {
  res.status(200).json({
    status: 'running',
    app: 'PPM Planner'
  });
};
