/*
 * ZIIDIASSIST-PROJECT-NOTICE-START
 * ZIIDIASSIST  |  TRADINGDASHBOARD
 * Repository : https://github.com/mosesmakaka/TradingDashboard
 * Maintainer : Moses Makaka <53109687+mosesmakaka@users.noreply.github.com>
 * File       : public/js/pwa-update.js
 * License    : Proprietary; see /LICENSE. This banner grants no license.
 * Scope      : Original expression/design/code; third-party terms remain.
 *              Architecture, methods, algorithms, and functional logic
 *              are covered only where applicable law grants protection.
 * ZIIDIASSIST-PROJECT-NOTICE-END
 */
"use strict";

(function (window) {
  window.NSE = window.NSE || {};
  window.NSE.createPwaUpdateController = function (serviceWorker, reload) {
    var activateOnUpdate = false;
    serviceWorker.addEventListener("controllerchange", function () {
      if (!activateOnUpdate) { return; }
      activateOnUpdate = false;
      reload();
    });
    return {
      apply: function (registration) {
        if (!registration || !registration.waiting) { return false; }
        activateOnUpdate = true;
        registration.waiting.postMessage({ type: "SKIP_WAITING" });
        return true;
      }
    };
  };
})(window);
