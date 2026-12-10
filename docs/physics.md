# Physical models

[← Documentation](README.md)

All models live in the runtime of `@blueprintsjs/sound` (`packages/sound/src/runtime/dsp.ts` of the blueprintsjs monorepo). It is plain JavaScript without dependencies, run by the editor's AudioWorklet,
by the offline renderer (WAV, tests) and by the exported module. For each model this page says what comes from a
formula in the literature and what was tuned (such places are marked *assumption* in the code).

Units: pressure at the listener in pascals, distances in metres, time in seconds. Levels are dB SPL (reference 20 µPa).

## Contents

* [Air](#air-iso-9613-1)
* [How an event becomes sound](#how-an-event-becomes-sound)
* [Rain](#rain), [hail](#hail), [drips](#drips), [particle impacts](#impacts-from-particles-and-games)
* [Surface](#surface): [contact noise](#contact-noise), [plates](#thin-structures-force-radiation-and-modes),
  [water](#water-the-minnaert-bubble), [splash and knocks](#film-splash-and-secondary-knocks),
  [states](#states-puddles-ice-snow-wetness)
* [Wind](#wind), [aeolian tones](#aeolian-tones), [leaves in the wind](#leaves-in-the-wind),
  [wind at the ear](#wind-at-the-ear), [cavity whistle](#cavity-whistle)
* [Bubbles of running water](#bubbles-of-running-water)
* [Thunder](#thunder)
* [Calibration and levels](#calibration-and-levels)
* [Sources](#sources)

---

## Air (ISO 9613-1)

The attenuation coefficient of the atmosphere α(f), dB/m, follows ISO 9613-1:1993 (eq. 3–5, humidity by annex B), from
the temperature, relative humidity and pressure of the weather:

* molar concentration of water vapour h = h_r · 10^C · p_r/p_a, C = −6.8346·(273.16/T)^1.261 + 4.6151;
* relaxation frequencies of oxygen and nitrogen f_rO, f_rN;
* α = 8.686·f²·[1.84·10⁻¹¹·(p_r/p_a)·√(T/T₀) + (T/T₀)^−5/2·(0.01275·e^−2239.1/T / (f_rO + f²/f_rO) + 0.1068·e^−3352/T / (f_rN + f²/f_rN))].

A test checks the result against the standard's table: at 20 °C, 50 % and 101.325 kPa, 4.66 dB/km at 1 kHz,
29.7 dB/km at 4 kHz, about 105 dB/km at 8 kHz.

A path of length d is replaced by a **one-pole low-pass** whose cut-off is the frequency where the loss on that path is
3 dB, as in `TerraSoundThunder` (an approximation of form). The table of cut-offs is rebuilt only when the weather
changes noticeably (steps of 0.25 °C, 1 %, 0.25 kPa, as in the engine patch AU1): 72 distances from 0.25 m to 40 km,
logarithmically spaced.

The speed of sound is that of dry air, c = 331.3·√(1 + t/273.15); the density is ρ = p/(R·T).

The line "Air: c = …, absorption at 4 kHz …" in the Weather panel shows these values for the current weather.

---

## How an event becomes sound

An impact is an event of one sample. The surface synthesizes its response and **writes it ahead into a stereo
buffer**, delayed by the travel time d/c, with:

* amplitude falling as 1/d, where d is the 3D distance to the point of the hit;
* the air low-pass of its own path;
* an equal-power stereo position by azimuth: L² + R² = 2, a sound straight ahead gives 1 and 1, so LZeq is the same in
  mono and stereo.

When a sound is given by its energy (contact noise, splash), the waveform is normalized so that ∫p²dt = E·ρc / (Ω·d²).
Ω = 2π for surfaces at ground level (radiation into the half-space above) and 4π for surfaces above the ear (a canopy,
a roof overhead).

### Thinning and Campbell's theorem

A heavy downpour puts hundreds of thousands to millions of drops per second on a 40 m disc. Each zone of a source emits
at most "Events per zone, /s". When there are more real hits, each event stands for rate/cap drops and its amplitude is
multiplied by √(rate/cap). For independent events the power spectrum is rate·E[|H(f)|²] (Campbell's theorem), so the
thinned stream has **the same spectrum and level**. It only sounds slightly less dense, which shows in the far field.

Drop sizes are drawn by **importance**: the probability of a size is ∝ flux × √(kinetic energy). Loud large drops are
drawn more often than their share, small ones less often, and the weight √(p_true/p_drawn) keeps the power unbiased.

---

## Rain

* **Size distribution**: Marshall & Palmer (1948), N(D) = N₀·e^−ΛD, Λ = 4.1·R^−0.21 mm⁻¹, D from 0.1 to 6 mm (larger
  drops break up). The tabulated N₀ = 8000 m⁻³mm⁻¹ is replaced by a normalization: the drops carry exactly the given rate
  R in mm/h.
* **Terminal velocity**: Atlas, Srivastava & Sekhon (1973), v = 9.65 − 10.3·e^−0.6D m/s.
* **Flux** through a horizontal surface: N(D)·v(D). A test compares the kinetic energy of the rain with the empirical
  e ≈ 11.9 + 8.73·log R J/(m²·mm).
* **Space**: in the near disc (r < "Near radius") every drop lands at its own place; the far ring extends to "Far
  radius". Inside the ring r is uniform over the area. The distance is √(r² + dh²), where dh is "Surface height" minus
  "Ear height". "Cover" is the share of the area taken by this surface.
* **Time**: a Poisson process (exponential intervals).

The node outputs the drop flux on the surface, /(m²·s). The Levels panel shows the flux and the real number of drops in
the near disc.

## Hail

* An exponential distribution (Cheng & English 1983), D from 5 to 50 mm, Λ is an input (typically 0.3–0.6 mm⁻¹).
* Speed: Knight & Heymsfield (1983), v = 8.445·D_cm^0.553 m/s.
* Ice of 900 kg/m³, rate as water equivalent; a solid hit with restitution e = 0.5.
* Contact time by Hertz (Johnson, "Contact Mechanics"): τ = 2.87·(m² / (R·E*²·v))^1/5. The effective modulus E* is
  taken as 5 GPa, ice on a hard surface (assumption). A 2 cm hailstone at 20 m/s gets τ ≈ 70 µs: a sharp click.

## Drips

Drops from leaves, eaves and a roof edge have one size: by Tate's law a drop leaves a tip at a size set by surface
tension, 3–6 mm for leaves. Spread ±12 %. Speed √(2gh), but not above the terminal velocity of that size.

## Impacts from particles and games

Outside impacts arrive in batches per frame. Each impact is 8 numbers relative to the listener: x, y (height above the
ear), z, speed, mass, size, liquid, restitution. A batch is **spread over the frame interval**: collisions happen during
the frame, not at its start, so 60 hits in one frame do not merge into one click. The order of the hits is kept. The
queue holds 8192 hits; on overflow the oldest are dropped.

---

## Surface

The Surface node picks a material and combines up to five mechanisms. The sound of one hit is the sum of those that fit
the material.

### Contact noise

The drop or hailstone stops on the surface. It radiates the energy **η·½mv²**, where η is the share of the kinetic
energy, tuned per material (see [calibration](#calibration-and-levels)). The waveform is the derivative of a Gaussian of
width τ/2:

* τ = D/v for a liquid drop (a drop spreads in about D/v), by Hertz for a solid;
* plus the compliance of the surface τ_s: soil 0.4 ms, grass 0.6, sand 1, snow 5 (+2) ms;
* porous surfaces add a two-pole low-pass: grass 4.5 kHz, sand 3 kHz, snow 700 Hz.

### Thin structures: force radiation and modes

This applies to *leaves, litter, metal, car, wood, glass, tent*.

1. **Radiation of the point force.** A force on an infinite plate below the coincidence frequency radiates the power
   W = ρ₀F² / (2π·c·m″) (Cremer & Heckl; Heckl 1959). Hence p(t) = ρ₀·F(t) / (2π·d·m″), where F(t) is a half-sine
   with impulse J = m·v·(1 + e) and duration τ. A plate smaller than the wavelength radiates less because the air flows
   round its edges: a high-pass at c/(2π·a), a being half the smaller side (assumption of form).
2. **Resonant modes (SEA).** The energy the force puts into the plate is E = Re(Y)·∫F²dt, with Y = 1/(8√(D·m″)) the point
   mobility of an infinite plate. It is split over the modes by the spectrum of the half-sine force
   |F̂(f)| = J·|cos(πfτ) / (1 − 4f²τ²)|. The energy is limited by the impedance match of the body (m/τ) and the plate
   (Z = 8√(D·m″)): a share 4r/(1 + r)² of the kinetic energy, r = Z·τ/m. A mode radiates the share
   η_rad / (η_rad + η_int), where η_rad = ρ₀cσ / (ωm″), and decays with d = π·f·(η_rad + η_int).
   * Mode frequencies f_mn = (π/2)·√(D/m″)·((m/l_x)² + (n/l_y)²), a simply supported plate. Each sheet takes a random
     set of 20 modes over the band 60 Hz – 16 kHz (a plate's modal density is uniform in frequency, so the set is
     stratified). There are 4 sheets with their own sizes ±6 %; a hit lands on a random one.
   * The radiation efficiency σ is rough: √(f/f_c) below coincidence (the upper bound of the Maidanik curve without the
     edge and corner terms), 1 above. For small free plates (leaves) σ is further limited by the dipole form
     (ka)²/2·(ka)²/(1 + (ka)²).
   * A wet film adds internal losses: +0.03 when fully wet (assumption).
   * `couple` is the share of the SEA energy a light compliant structure really gets from a drop: the drop spreads
     instead of striking like a solid. It is a calibration: leaves and litter 0.005, tent 0.01. Without it a canopy in
     10 mm/h of rain gave about 89 dB(A).

| Material | E, Pa | ρ, kg/m³ | h | Size, m | η_int |
|---|---|---|---|---|---|
| Leaves | 3·10⁷ | 800 | 0.25 mm | 0.08 × 0.05 | 0.3 |
| Litter | 8·10⁸ | 500 | 0.2 mm | 0.06 × 0.04 | 0.12 |
| Metal (roof) | 2.05·10¹¹ | 7850 | 0.5 mm | 1 × 2 | 0.004 |
| Car | 2.05·10¹¹ | 7850 | 0.8 mm | 1.2 × 1.6 | 0.01 |
| Wood | 1.1·10¹⁰ | 550 | 20 mm | 0.15 × 2 | 0.015 |
| Glass | 6.9·10¹⁰ | 2500 | 4 mm | 0.8 × 1.2 | 0.002 |
| Tent | 2·10⁹ | 1100 | 0.2 mm | 1.5 × 2 | 0.06 |

E, ρ and η come from the reference tables of Cremer, Heckl & Petersson; leaves, litter and fabric are estimates.

### Water: the Minnaert bubble

* **Entrainment.** Drops of 0.8–1.1 mm at terminal speed entrain a bubble every time (regular entrainment, Pumphrey &
  Crum 1990; Prosperetti & Oguz 1993). Its radius is about 0.22 mm, hence the 14–16 kHz peak of rain noise on water.
  In the model the probability is a Gaussian around 0.95 mm with σ 0.1 mm. Drops above 2.2 mm entrain bubbles
  irregularly (Medwin et al. 1992): here with probability 0.5, radius log-uniform from 0.4 to 2 mm.
* **Frequency**: Minnaert, f₀ = √(3γP₀/ρ) / (2πa) ≈ 3.26/a, γ = 1.4, P₀ the air pressure of the weather.
* **Damping and the rising pitch** (the bubble rises to the surface): van den Doel 2005, d = 0.13/a + 0.0072·a^−3/2 s⁻¹,
  f(t) = f₀·(1 + ξ·d·t), ξ = 0.1.
* **Amplitude**: the monopole of an oscillating bubble, p = ρ_w·a³·ω₀²·ε / r in water. The initial relative excursion
  ε = 0.03 and the transfer into air across the surface κ = 1.5·10⁻³ are assumptions: the level was set by ear and by the
  overall level of rain on water. Without them one would have to compute the anomalous transparency of the water–air
  interface for a shallow source (Godin 2006).

### Film splash and secondary knocks

* **Splash**: a noise burst (first difference, no low end) about 1.2 ms·(D/2 mm) long with the energy
  0.35·film·η·½mv². "Film" is 1 on water, 0.6 for mud, plus 0.8·wetness (assumption).
* **Knocks**: 1–4 small clicks in the first 0.2–4 ms — gravel (pebbles), litter (dry leaves), grass (blades). Their share
  is added to the contact energy.

### States: puddles, ice, snow, wetness

The state inputs are **shares of the area**. Each hit goes to one model:

1. with the probability "Water (puddles)" the hit lands in a puddle. If the puddle is frozen (probability "Ice"), it
   sounds like ice, otherwise like water (bubble and splash);
2. otherwise, with the probability "Snow cover", it sounds like snow: soft, a long contact, a 700 Hz low-pass;
3. otherwise, with the probability "Ice", it sounds like ice (a hard surface);
4. otherwise it sounds like the material. "Wetness" adds the film splash, and for plates also damping.

So the same Street sounds different in the rain, after a frost and under snow without changing the graph: the states
arrive through channels, like `uState_*` in the material editor.

---

## Wind

The **Wind** node gives the speed at a height z from the 10 m wind:

* log profile U(z) = U₁₀·ln(z/z₀) / ln(10/z₀); z₀ is the roughness: 0.03 m grass, 0.5–1 m forest;
* turbulence is an Ornstein–Uhlenbeck process, i.e. an exponential autocorrelation, the first-order fit of the Kaimal
  spectrum. σ = I·U, time scale T = L/U;
* the intensity I: when the weather gives a gust, from the gust factor G = 1 + g·I with peak factor g = 3.5 (Wieringa
  1973), otherwise the standard estimate I = 1/ln(z/z₀);
* outputs: the instantaneous speed, the mean speed and the intensity.

### Aeolian tones

A cylinder of diameter d sheds vortices at **f = St·U/d** (St ≈ 0.2 for 300 < Re < 2·10⁵, Re = U·d/ν; no shedding below
Re ≈ 47). The fluctuating lift is a dipole (Curle 1955): p = cos θ/(4πcr)·dF/dt. The force on one correlation length
l_c ≈ 5d is F = ½ρU²·C_L′·d·l_c (C_L′ ≈ 0.4, Phillips 1956; Etkin et al. 1957). Hence

p_rms = St·ρ·U³·C_L′·l_c / (4·c·r) · cos θ_rms,

with incoherent sums × √(l/l_c) × √N. The elements lie between "Distance min" and "max", and 1/r² is averaged over the
ring. The tone of each group is a narrow band (Q ≈ 10) because the local wind at each element wanders around the mean (an
O–U process of its own: 15 %, 0.4 s — assumption). There are 12 groups with diameters spread logarithmically between min
and max. The pressure grows as U³: stronger wind means louder and higher.

### Leaves in the wind

Leaves flutter at f = St_l·U/chord (St_l ≈ 0.05) and at each flap hit a neighbour with probability 0.3. Flutter starts
above "Onset". Knock speed ≈ 0.12·U, effective mass ≈ 0.2 of the leaf, soft contact 0.6 ms. These numbers are all
assumptions, but the sound itself comes from the physics of the Leaves surface: the dependence on the wind follows by
itself.

### Wind at the ear

This is not radiated sound but turbulent pressure on the head (pseudo-sound): p′ ≈ C·ρ·I·U². Eddies larger than the head
give a band up to U/(π·0.18 m), with the −5/3 slope above (Kolmogorov). C = 0.02 sits between a bare microphone and an ear
with a pinna (assumption). "Shelter" (a hood, a wall, a cabin) reduces it from 0 to 1.

### Cavity whistle

Helmholtz resonance: f_r = c/(2π)·√(S/(V·L′)), L′ = L + 1.7·√(S/π) with end corrections. The shear layer over an opening
of width w sheds at f_s = St·U/w (St ≈ 0.3). The cavity sings when the two lock in: gain = exp(−((f_s/f_r − 1)/0.2)²).
The level is an empirical share of ½ρU² at 1 m (assumption).

---

## Bubbles of running water

A brook, a waterfall, surf: the same Minnaert bubble, without drops. "Rate" is bubbles per second, radii follow the power
law p(a) ∝ a^−γ between min and max. For bubbles in a breaking wave γ ≈ 3/2 (Deane & Stokes 2002); the exponent is an
input. The excursion ε is log-normal around the given value, the distance ±50 %, the stereo width is an input.

---

## Thunder

The Lightning node is the `TerraSoundThunder` model (A6, 22–23.11):

* **Channel**: a random zigzag from "Channel top" to the ground in 3 m segments (the resolution of Ribner & Roy). The angle
  between neighbouring segments averages "Tortuosity" = 16° (Hill 1968); the direction is kept downwards.
* **The N-wave of each segment.**
  * Relaxation radius R_c = √(E_l / (π·P₀(h))) (Few, eq. 4.2).
  * The positive phase lengthens with distance by Few, eq. 4.4 (Otterman 1959).
  * 0.18 % of the channel energy goes into sound (Holmes et al. 1971).
  * Directivity: 80 % of the energy within ±30° of the plane normal to the segment (Few 1974a).
  * A segment is a line, so the N-wave is convolved with a rectangle of length l·sin ψ / c.
* **Air**: ISO 9613-1, a 3 dB low-pass for the path of each segment.
* **Refraction** (Few, eq. 4.8, Fleagle 1949): the grazing ray is a parabola l² = 4·T₀·h / Γ with Γ = 9.8 K/km. Beyond it
  lies a shadow with the attenuation of the first mode (at most 25 dB).
* **Return strokes** (Rakov & Uman 2003): a third of the flashes are single, the rest give 2–8 strokes about 60 ms apart
  (log-normal). Later strokes are 3 dB weaker.
* **Roll texture and clap**, the decision of 23.11: the physical sum alone gives only rare clicks of separate fronts
  ("ripping"). So the roll is the octave envelopes of the physics (τ 0.3 s) laid on noise of the same band, and the clap
  is a broadband burst per stroke, "Clap, dB" louder than the roll 1–3 s after the first wave.
* The composition runs **in slices inside the audio thread**: a generator does a bounded piece of work every 128 samples
  while the sound travels to the listener (3 s from 1 km).

With a rate from the weather the strikes come as a Poisson process. The distance is spread log-normally around the given
one ("Spread"), the bearing as well. On the map a strike is a yellow dot (distant ones are pushed to the edge).

> Thunder is loud: about 120 dB SPL peak at 3 km. At a full scale of 100 dB SPL it overloads the digital output, as in the
> Thunderstorm example. For storm sounds set the Sound Output's full scale to 120–125 dB SPL and correct the listening
> volume with the Monitor. In the game `TerraSoundThunder` limits the peak with `head_db` for the same reason.

![A lightning strike: spectrum and levels](images/04-stage-thunder.png)

---

## Calibration and levels

The contact-noise constants (η) are tuned so that rain on asphalt at an ear height of 1.7 m gives about the levels
usually quoted for rain: light 40–45 dB(A), heavy 60–65 dB(A). There has been no chance yet to compare them with own
recordings. The levels below are **model output** with a near radius of 6 m and a far radius of 40 m unless stated
otherwise. The test `physics.test.ts` keeps the row "asphalt, 10 mm/h" within 52–58 dB(A).

| Surface | Conditions | LAeq, dB | LZeq, dB |
|---|---|---|---|
| Asphalt | rain 1 mm/h | 44 | 43 |
| Asphalt | 10 mm/h | 56 | 56 |
| Asphalt | 50 mm/h | 64 | 64 |
| Asphalt | 10 mm/h, half in puddles | 58 | 57 |
| Soil | 10 mm/h | 50 | 53 |
| Grass | 10 mm/h | 51 | 55 |
| Gravel | 10 mm/h | 57 | 57 |
| Litter | 10 mm/h | 74 | 74 |
| Snow | 10 mm/h | 18 | 45 |
| Water | 10 mm/h | 50 | 50 |
| Leaves (canopy 7 m above the ear) | 10 mm/h | 70 | 70 |
| Metal roof (1.3 m above the ear, radii 3/6 m) | 10 mm/h | 78 | 79 |
| Tent (0.5 m above the ear, 2/3 m) | 10 mm/h | 78 | 81 |
| Glass (at ear level, 2/3 m) | 10 mm/h | 69 | 70 |
| Metal roof | hail 10 mm/h (Λ 0.45) | 106 | 107 |
| Asphalt | hail 10 mm/h | 57 | 58 |

What this shows:

* wetness barely changes the level on asphalt (+0–1 dB); puddles add about 2 dB and the 14 kHz bubble band;
* snow almost silences the hits, leaving a low thump (in LZeq);
* dry litter is loud: the clicks of light dry leaves are 18 dB above asphalt. That matches how rain on fallen leaves
  sounds, but the `couple` constant here is tuned;
* hail on asphalt is no louder than rain: the contact is short and the noise energy is set by the asphalt's η. What is
  loud is the structures it hits.

The full scale (0 dBFS) is set on the Sound Output: 100 dB SPL by default, like `TerraSoundHearing.full_scale_spl`. The
test `compiler.test.ts` checks the chain: a 1 kHz sine of 0.2 Pa rms gives 77 dB SPL, and the A-weighting at 1 kHz is
0 dB.

---

## Sources

* ISO 9613-1:1993 — attenuation of sound by the atmosphere. ISO 9613-2 — propagation outdoors (used in
  `TerraSoundPaths`).
* Marshall J. S., Palmer W. M. (1948). The distribution of raindrops with size. J. Meteor. 5.
* Atlas D., Srivastava R. C., Sekhon R. S. (1973). Doppler radar characteristics of precipitation at vertical incidence.
  Rev. Geophys. 11.
* Cheng L., English M. (1983). A relationship between hailstone concentration and size. J. Atmos. Sci. 40.
* Knight N. C., Heymsfield A. J. (1983). Measurement and interpretation of hailstone density and terminal velocity.
  J. Atmos. Sci. 40.
* Johnson K. L. (1985). Contact Mechanics — Hertzian contact time.
* Cremer L., Heckl M., Petersson B. A. T. Structure-Borne Sound. Heckl M. (1959) — radiation of a plate driven by a point
  force.
* Lyon R. H., DeJong R. G. Theory and Application of Statistical Energy Analysis — SEA, loss factors.
* Minnaert M. (1933). On musical air-bubbles and the sounds of running water. Phil. Mag. 16.
* Pumphrey H. C., Crum L. A. (1990). Free oscillations of near-surface bubbles as a source of the underwater noise of
  rain. JASA 87.
* Prosperetti A., Oguz H. N. (1993). The impact of drops on liquid surfaces and the underwater noise of rain. Annu. Rev.
  Fluid Mech. 25.
* Medwin H. et al. (1992). The anatomy of underwater rain noise. JASA 92.
* van den Doel K. (2005). Physically-based models for liquid sounds. ACM TAP 2(4).
* Deane G. B., Stokes M. D. (2002). Scale dependence of bubble creation mechanisms in breaking waves. Nature 418.
* Godin O. A. (2006). Anomalous transparency of water-air interface for low-frequency sound. PRL 97.
* Curle N. (1955). The influence of solid boundaries upon aerodynamic sound. Proc. R. Soc. A 231.
* Phillips O. M. (1956). The intensity of Aeolian tones. J. Fluid Mech. 1.
* Etkin B., Korbacher G. K., Keefe R. T. (1957). Acoustic radiation from a stationary cylinder in a fluid stream. JASA 29.
* Wieringa J. (1973). Gust factors over open water and built-up country. Boundary-Layer Meteorol. 3.
* Kaimal J. C. et al. (1972). Spectral characteristics of surface-layer turbulence. QJRMS 98.
* Ribner H. S., Roy D. (1982). Acoustics of thunder: a quasilinear model for tortuous lightning. JASA 72.
* Few A. A. (1986). Acoustic radiations from lightning. The Earth's Electrical Environment, NAS.
* Holmes C. R. et al. (1971). On the power spectrum and mechanism of thunder. JGR 76.
* Rakov V. A., Uman M. A. (2003). Lightning: Physics and Effects.
* IEC 61672-1 — A-weighting of sound level meters.
