/* Ad / native bridge for the Android shell.
   Same interface the old game used:
   - gradle.event_ext("...")  -> jacob.do_event(...) native actions
   - gradle.showInter()       -> console message "jacob|show_inter" shows the interstitial ad
*/
var gradle = {
  isMobile: /(android|iphone|ipad|ipod)/i.test(navigator.userAgent),
  intervalAds: 2,       // show an interstitial every N race starts
  currentInterval: 0,

  log: function (val) {
    try { console.log(typeof val === 'string' ? val : JSON.stringify(val)); } catch (e) {}
  },

  event_ext: function (val) {
    if (typeof jacob !== 'undefined' && jacob && typeof jacob.do_event === 'function') {
      try { jacob.do_event(val); } catch (e) {}
    }
  },

  checkInterval: function () {
    if (++gradle.currentInterval >= gradle.intervalAds) {
      gradle.currentInterval = 0;
      return true;
    }
    return false;
  },

  showInter: function (force) {
    if (force || gradle.checkInterval()) {
      gradle.log('jacob|show_inter');
    }
  },

  hideBanner: function () { gradle.event_ext('hide_banner'); },
  showBanner: function () { gradle.event_ext('show_banner'); }
};
