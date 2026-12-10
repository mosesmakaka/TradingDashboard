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
