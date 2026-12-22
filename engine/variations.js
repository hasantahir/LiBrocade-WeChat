// Copyright (C) 2026 Hasan T Abbas and Guiying (Sarah) Fu
// SPDX-License-Identifier: AGPL-3.0-or-later OR LicenseRef-Commercial
// engine/variations.js: other cloths near the one being designed (变化 · 换一批).
//
// A variation keeps what the user chose (the main motif, the colours, the cloth, the
// thread, the weave, the density, the symmetry) and changes what surrounds it: the motif
// beside the main one, taken from the same group of motifs, the side bands, and the seed,
// which deals out the colours. A new seed alone would only move the colours about.

'use strict';

const { BANDS, FIGURE_LIST, FIGURE_META, MOTIF_TAXONOMY, getMotifTaxonomy } = require('./motifs');

function mainMotif(design) {
  const seq = Array.isArray(design.figureSequence) ? design.figureSequence : [];
  if (design.figure && seq.indexOf(design.figure) >= 0) return design.figure;
  return seq[0] || design.figure || 'deer';
}

/** What a batch of variations belongs to; when this changes, the batch is out of date. */
function variationKey(design) {
  return [design.format, design.technique, design.centreMode, design.customLayout, mainMotif(design),
    (design.figureSequence || []).length, !!design.symmetryLR].join('|');
}

/** The part of a design that a variation sets. */
function variationOf(design) {
  return {
    seed: design.seed,
    band: design.band,
    figure: design.figure,
    figureSequence: (design.figureSequence || []).slice()
  };
}

function sameVariation(a, b) {
  return a.seed === b.seed && a.band === b.band
    && (a.figureSequence || []).join() === (b.figureSequence || []).join();
}

/** Motifs that belong with the main one: for a traditional motif its group (animals,
 *  plants, ...), otherwise, or if the group is small, its library (Li heritage, dinosaurs,
 *  pets, communications, ...). */
function companions(main) {
  const tax = getMotifTaxonomy(main) || {};
  const family = MOTIF_TAXONOMY.find((p) => p.id === tax.primaryId);
  const group = family && family.id === 'traditional' && family.subcategories.find((g) => g.id === tax.subId);
  const near = ((group && group.figureIds) || []).filter((id) => id !== main && FIGURE_META[id]);
  if (near.length >= 4) return near;
  const library = (FIGURE_META[main] || {}).category;
  return FIGURE_LIST.filter((f) => f.id !== main && f.category === library).map((f) => f.id);
}

function shuffled(list, rand) {
  const out = list.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const t = out[i]; out[i] = out[j]; out[j] = t;
  }
  return out;
}

/** `count` variations of a design, each unlike the others and unlike the design itself. */
function makeVariations(design, count = 3, rand = Math.random) {
  const seq = Array.isArray(design.figureSequence) && design.figureSequence.length
    ? design.figureSequence : [mainMotif(design)];
  const main = mainMotif(design);
  const n = seq.length;
  const keepMotifs = design.centreMode !== 'figures' || n < 2 || seq.indexOf('custom') >= 0;
  const others = keepMotifs ? [] : shuffled(companions(main), rand);
  const bands = shuffled(BANDS.map((b) => b.id).filter((id) => id !== design.band), rand);
  // the same from left and from right, so that a mirrored cloth keeps both motifs
  const fromEdge = (i) => Math.min(i, n - 1 - i);
  const seeds = new Set([design.seed]);
  const out = [];
  for (let k = 0; k < count; k++) {
    let seed;
    do { seed = Math.floor(rand() * 999) + 1; } while (seeds.has(seed));
    seeds.add(seed);
    const other = others.length ? others[k % others.length] : null;
    out.push({
      seed,
      band: bands.length ? bands[k % bands.length] : design.band,
      figure: design.figure,
      figureSequence: other
        ? seq.map((_, i) => ((fromEdge(i) % 2 === 0) === (k % 2 === 0) ? main : other))
        : seq.slice()
    });
  }
  return out;
}

module.exports = { makeVariations, variationKey, variationOf, sameVariation, mainMotif };
