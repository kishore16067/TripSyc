/* Tripsyc API address.
   - Open the site at http://localhost:5000 (served by the backend): uses /api.
   - If you open the pages another way (VS Code Live Server, etc.), requests are sent to
     the backend on port 5000 of the same host name. Start the backend first: cd backend && npm start
   You can override by setting window.TRIPSYNC_API_BASE before this file. */
(function () {
  if (window.TRIPSYNC_API_BASE) return;
  var loc = window.location;
  var servedByBackend = (loc.protocol === 'http:' || loc.protocol === 'https:') && (loc.port === '5000' || loc.port === '');
  window.TRIPSYNC_API_BASE = servedByBackend ? '/api' : 'http://' + (loc.hostname || 'localhost') + ':5000/api';
})();
