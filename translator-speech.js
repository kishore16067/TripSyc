/* Speech playback helper. Exported for focused tests and shared by the browser UI. */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.TripSyncSpeech = api;
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function createPlayer(synthesis, Utterance, timers) {
    timers = timers || {};
    var schedule = timers.setTimeout || setTimeout;
    var unschedule = timers.clearTimeout || clearTimeout;
    var generation = 0;
    var launchTimer = null;
    var watchdogTimer = null;
    var activeUtterance = null;

    function clearTimers() {
      if (launchTimer !== null) unschedule(launchTimer);
      if (watchdogTimer !== null) unschedule(watchdogTimer);
      launchTimer = null;
      watchdogTimer = null;
    }

    function cancel() {
      generation += 1;
      clearTimers();
      activeUtterance = null;
      if (synthesis && typeof synthesis.cancel === 'function') {
        try { synthesis.cancel(); } catch (_) {}
      }
    }

    function speak(text, language, onState) {
      cancel();
      var token = generation;
      var phrase = String(text || '').trim();
      language = language || {};
      var locale = language.v || language.c || 'en-US';
      var notify = typeof onState === 'function' ? onState : function () {};
      if (!phrase) {
        notify({ type: 'error', message: 'There is no translated text to play.' });
        return;
      }
      if (!synthesis || typeof synthesis.speak !== 'function' || typeof Utterance !== 'function') {
        notify({ type: 'error', message: 'Speech playback is not supported in this browser.' });
        return;
      }

      notify({ type: 'preparing' });
      // A short pause after cancel avoids browser engines dropping the next utterance.
      launchTimer = schedule(function () {
        launchTimer = null;
        if (token !== generation) return;
        var utterance;
        try {
          utterance = new Utterance(phrase);
          utterance.lang = locale;
          utterance.rate = 0.9;
          utterance.pitch = 1;
          utterance.volume = 1;

          var voices = typeof synthesis.getVoices === 'function' ? synthesis.getVoices() || [] : [];
          var normalizedLocale = String(locale).toLowerCase().replace(/_/g, '-');
          var primary = normalizedLocale.split('-')[0];
          var voice = voices.find(function (candidate) {
            return String(candidate.lang || '').toLowerCase().replace(/_/g, '-') === normalizedLocale;
          }) || voices.find(function (candidate) {
            return String(candidate.lang || '').toLowerCase().replace(/_/g, '-').split('-')[0] === primary;
          });
          var fallback = false;
          if (!voice && voices.length) {
            voice = voices.find(function (candidate) { return candidate.default; }) || voices[0];
            fallback = true;
          } else if (!voice) {
            // Let the browser select its default voice when its voice list is still empty.
            fallback = true;
          }
          if (voice) utterance.voice = voice;
          activeUtterance = utterance;
          var started = false;

          utterance.onstart = function () {
            if (token !== generation) return;
            started = true;
            if (watchdogTimer !== null) unschedule(watchdogTimer);
            watchdogTimer = null;
            notify({ type: 'started', fallback: fallback, voiceName: voice && voice.name || '' });
          };
          utterance.onend = function () {
            if (token !== generation) return;
            if (watchdogTimer !== null) unschedule(watchdogTimer);
            watchdogTimer = null;
            activeUtterance = null;
            notify({ type: 'finished' });
          };
          utterance.onerror = function (event) {
            if (token !== generation) return;
            if (watchdogTimer !== null) unschedule(watchdogTimer);
            watchdogTimer = null;
            activeUtterance = null;
            var reason = event && event.error ? ' (' + event.error + ')' : '';
            notify({ type: 'error', message: 'This device could not play the voice' + reason + '. Check its sound output or try another language.' });
          };

          synthesis.speak(utterance);
          watchdogTimer = schedule(function () {
            watchdogTimer = null;
            if (token !== generation || started || activeUtterance !== utterance) return;
            if (!synthesis.speaking && !synthesis.pending) {
              activeUtterance = null;
              notify({ type: 'error', message: 'Audio did not start. Check your sound output and try Listen again.' });
            }
          }, 1800);
        } catch (_) {
          if (token === generation) notify({ type: 'error', message: 'This device could not start speech playback. Check its sound output and try again.' });
        }
      }, 120);
    }

    return { speak: speak, cancel: cancel };
  }

  function getBrowserSpeech(scope) {
    scope = scope || {};
    var synthesis = scope.speechSynthesis || scope.webkitSpeechSynthesis || null;
    var Utterance = scope.SpeechSynthesisUtterance || scope.webkitSpeechSynthesisUtterance || null;
    return {
      synthesis: synthesis,
      Utterance: typeof Utterance === 'function' ? Utterance : null,
      supported: !!(synthesis && typeof synthesis.speak === 'function' && typeof Utterance === 'function')
    };
  }

  return { createPlayer: createPlayer, getBrowserSpeech: getBrowserSpeech };
}));
