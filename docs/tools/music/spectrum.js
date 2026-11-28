(function () {
  'use strict';

  const BAND_COUNT = 48;
  const FFT_SIZE = 2048;
  const sample = window.AuraSampleSpectrum;
  const sampleBytes = sample ? Uint8Array.from(atob(sample.data), function (character) {
    return character.charCodeAt(0);
  }) : null;
  const gameSpectra = new Map();
  const pendingGameSpectra = new Map();
  const decodedFiles = new Map();
  const pendingFiles = new Map();
  const real = new Float32Array(FFT_SIZE);
  const imaginary = new Float32Array(FFT_SIZE);
  const logs = new Float32Array(BAND_COUNT);
  const windowValues = new Float32Array(FFT_SIZE);

  for (let i = 0; i < FFT_SIZE; i += 1) {
    windowValues[i] = .5 - .5 * Math.cos(2 * Math.PI * i / (FFT_SIZE - 1));
  }

  function prepare(track) {
    if (track.id === 'sample-10c') return Promise.resolve(Boolean(sampleBytes));
    if (track.spectrum) return prepareGameSpectrum(track);
    if (decodedFiles.has(track.id)) return Promise.resolve(true);
    if (pendingFiles.has(track.id)) return pendingFiles.get(track.id);
    if (!track.file) return Promise.resolve(false);

    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return Promise.resolve(false);
    const job = (async function () {
      let context = null;
      try {
        context = new AudioContextClass();
        const bytes = await track.file.arrayBuffer();
        const buffer = await context.decodeAudioData(bytes);
        decodedFiles.set(track.id, buffer);
        return true;
      } catch (_) {
        return false;
      } finally {
        if (context) context.close().catch(function () {});
        pendingFiles.delete(track.id);
      }
    })();
    pendingFiles.set(track.id, job);
    return job;
  }

  function prepareGameSpectrum(track) {
    if (gameSpectra.has(track.id)) return Promise.resolve(true);
    if (pendingGameSpectra.has(track.id)) return pendingGameSpectra.get(track.id);
    const job = new Promise(function (resolve) {
      const script = document.createElement('script');
      script.src = track.spectrum;
      script.onload = function () {
        let ready = false;
        const chunk = window.AuraSpectrumChunks && window.AuraSpectrumChunks[track.id];
        if (chunk && chunk.bands === BAND_COUNT) {
          try {
            const bytes = Uint8Array.from(atob(chunk.data), function (character) {
              return character.charCodeAt(0);
            });
            if (bytes.length === chunk.frames * chunk.bands) {
              gameSpectra.set(track.id, { bytes: bytes, fps: chunk.fps, frames: chunk.frames });
              ready = true;
            }
          } catch (_) {}
          delete window.AuraSpectrumChunks[track.id];
        }
        script.remove();
        pendingGameSpectra.delete(track.id);
        resolve(ready);
      };
      script.onerror = function () {
        script.remove();
        pendingGameSpectra.delete(track.id);
        resolve(false);
      };
      document.head.appendChild(script);
    });
    pendingGameSpectra.set(track.id, job);
    return job;
  }

  function readPacked(bytes, framesPerSecond, frameCount, time, output) {
    const framePosition = Math.max(0, time * framesPerSecond);
    const first = Math.min(frameCount - 1, Math.floor(framePosition));
    const second = Math.min(frameCount - 1, first + 1);
    const blend = Math.min(1, framePosition - first);
    const firstOffset = first * BAND_COUNT;
    const secondOffset = second * BAND_COUNT;
    for (let band = 0; band < BAND_COUNT; band += 1) {
      output[band] = bytes[firstOffset + band] * (1 - blend) +
        bytes[secondOffset + band] * blend;
    }
    return true;
  }

  function fft() {
    let reverse = 0;
    for (let i = 1; i < FFT_SIZE; i += 1) {
      let bit = FFT_SIZE >> 1;
      while (reverse & bit) {
        reverse ^= bit;
        bit >>= 1;
      }
      reverse ^= bit;
      if (i < reverse) {
        const temporaryReal = real[i];
        const temporaryImaginary = imaginary[i];
        real[i] = real[reverse];
        imaginary[i] = imaginary[reverse];
        real[reverse] = temporaryReal;
        imaginary[reverse] = temporaryImaginary;
      }
    }

    for (let length = 2; length <= FFT_SIZE; length <<= 1) {
      const angle = -2 * Math.PI / length;
      const stepReal = Math.cos(angle);
      const stepImaginary = Math.sin(angle);
      for (let start = 0; start < FFT_SIZE; start += length) {
        let factorReal = 1;
        let factorImaginary = 0;
        for (let offset = 0; offset < length / 2; offset += 1) {
          const left = start + offset;
          const right = left + length / 2;
          const otherReal = real[right] * factorReal - imaginary[right] * factorImaginary;
          const otherImaginary = real[right] * factorImaginary + imaginary[right] * factorReal;
          real[right] = real[left] - otherReal;
          imaginary[right] = imaginary[left] - otherImaginary;
          real[left] += otherReal;
          imaginary[left] += otherImaginary;
          const nextReal = factorReal * stepReal - factorImaginary * stepImaginary;
          factorImaginary = factorReal * stepImaginary + factorImaginary * stepReal;
          factorReal = nextReal;
        }
      }
    }
  }

  function readDecoded(track, time, output) {
    const buffer = decodedFiles.get(track.id);
    if (!buffer) return false;
    const channel = buffer.getChannelData(0);
    const middle = Math.floor(Math.max(0, time) * buffer.sampleRate);
    let squared = 0;
    for (let i = 0; i < FFT_SIZE; i += 1) {
      const position = middle + i - FFT_SIZE / 2;
      const value = position >= 0 && position < channel.length ? channel[position] : 0;
      squared += value * value;
      real[i] = value * windowValues[i];
      imaginary[i] = 0;
    }
    fft();

    const binHertz = buffer.sampleRate / FFT_SIZE;
    let peak = 0;
    for (let band = 0; band < BAND_COUNT; band += 1) {
      const lowerHertz = 35 * Math.pow(10000 / 35, band / BAND_COUNT);
      const upperHertz = 35 * Math.pow(10000 / 35, (band + 1) / BAND_COUNT);
      const lower = Math.max(1, Math.floor(lowerHertz / binHertz));
      const upper = Math.min(FFT_SIZE / 2, Math.max(lower + 1, Math.ceil(upperHertz / binHertz)));
      let magnitudeSquared = 0;
      for (let bin = lower; bin < upper; bin += 1) {
        magnitudeSquared += real[bin] * real[bin] + imaginary[bin] * imaginary[bin];
      }
      const magnitude = Math.sqrt(magnitudeSquared / Math.max(1, upper - lower));
      logs[band] = Math.log1p(magnitude);
      peak = Math.max(peak, logs[band]);
    }
    const rms = Math.sqrt(squared / FFT_SIZE);
    const gate = Math.min(1, rms * 22);
    for (let band = 0; band < BAND_COUNT; band += 1) {
      output[band] = peak > .05 ?
        Math.pow(logs[band] / peak, 1.12) * gate * 255 : 0;
    }
    return true;
  }

  function readBands(track, time, output) {
    if (!output || output.length < BAND_COUNT) return false;
    if (track.id === 'sample-10c') return sampleBytes ?
      readPacked(sampleBytes, sample.fps, sample.frames, time, output) : false;
    const packed = gameSpectra.get(track.id);
    if (packed) return readPacked(packed.bytes, packed.fps, packed.frames, time, output);
    return readDecoded(track, time, output);
  }

  window.AuraSpectrum = Object.freeze({
    bands: BAND_COUNT,
    prepare: prepare,
    readBands: readBands
  });
})();
