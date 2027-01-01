////////GD precision calculator
// THE PRECISION CALCULATION ALGORITHM WAS WRITTEN BY NaNDL. Much thanks for letting us use the code.
// See https://nandl.pages.dev/#about
//

// (function () {
//   "use strict";
//TODO: Do we need?
const DEFAULT_CONSTANTS = {
    kt: 0.0016520833717346,
    ku: 0.0002727763242154,
    kc: 0.2784421686721826,
};

  const IGNORED_WINDOW = "-";

function clamp(value, minimum, maximum) {
    return Math.min(Math.max(value, minimum), maximum);
}

// erf(x) = sign(x) * P(1/2, xÂ²). This evaluates the regularized gamma
// function with a convergent series or continued fraction so the browser
// result closely matches Python's math.erf without adding a dependency.
function erf(value) {
    if (value === 0) {
      return 0;
    }

    const sign = value < 0 ? -1 : 1;
    const x = value * value;
    const a = 0.5;
    const epsilon = 1e-15;
    const maximumIterations = 200;
    const exponent = -x + a * Math.log(x) - Math.log(Math.sqrt(Math.PI));

    if (x < a + 1) {
      let term = 1 / a;
      let sum = term;
      let denominator = a;

      for (let iteration = 1; iteration <= maximumIterations; iteration += 1) {
        denominator += 1;
        term *= x / denominator;
        sum += term;
        if (Math.abs(term) < Math.abs(sum) * epsilon) {
          break;
        }
      }

      return sign * sum * Math.exp(exponent);
    }

    const tiny = 1e-300;
    let b = x + 1 - a;
    let c = 1 / tiny;
    let d = 1 / b;
    let fraction = d;

    for (let iteration = 1; iteration <= maximumIterations; iteration += 1) {
      const numerator = -iteration * (iteration - a);
      b += 2;
      d = numerator * d + b;
      if (Math.abs(d) < tiny) {
        d = tiny;
      }
      c = b + numerator / c;
      if (Math.abs(c) < tiny) {
        c = tiny;
      }
      d = 1 / d;
      const delta = d * c;
      fraction *= delta;
      if (Math.abs(delta - 1) < epsilon) {
        break;
      }
    }

    return sign * (1 - Math.exp(exponent) * fraction);
}

function probabilityTwoSided(k) {
    return k <= 0 ? 0 : erf(k / Math.SQRT2);
}

function parseRun(sourceRows, options = {}) {
    const rows = Array.isArray(sourceRows)
      ? sourceRows
      : String(sourceRows)
          .replace(/\r\n?/g, "\n")
          .split("\n")
          .filter((line) => line.trim() && !line.trim().startsWith("#"))
          .map((line) => {
            const parts = line.trim().split(/\s+/);
            return { input: parts[0], timePosition: parts[1], frameWindow: parts[2] };
          });
    const gameFps = Number(options.gameFps ?? 240);
    const windowFps = Number(options.windowFps ?? 240);
    const respawnSeconds = Number(options.respawnSeconds ?? 0);
    const timeInSeconds = Boolean(options.timeInSeconds);

    if (!timeInSeconds && (!Number.isFinite(gameFps) || gameFps <= 0)) {
      throw new Error("Game FPS must be greater than 0.");
    }
    if (!Number.isFinite(windowFps) || windowFps <= 0) {
      throw new Error("Window FPS must be greater than 0.");
    }
    if (!Number.isFinite(respawnSeconds) || respawnSeconds < 0) {
      throw new Error("Respawn time must be 0 seconds or greater.");
    }

    const inputs = [];
    const times = [];
    const values = [];

    rows.forEach((row) => {
      const input = Number(row.input);
      const timePosition = Number(row.timePosition);
      const frameWindowText = String(row.frameWindow).trim();
      const frameWindow = frameWindowText === IGNORED_WINDOW ? null : Number(frameWindowText);
      if (!Number.isInteger(input) || !Number.isFinite(timePosition) || (frameWindow !== null && !Number.isFinite(frameWindow))) {
        return;
      }

      inputs.push(input);
      times.push(respawnSeconds + (timeInSeconds ? timePosition : timePosition / gameFps));
      values.push(frameWindow);
    });

    if (!inputs.length) {
      throw new Error("No valid input rows were found.");
    }

    const maxFrames = values.reduce((highest, value) => {
      if (value === null) {
        return highest;
      }
      return Math.max(highest, value === 0 ? 1 : value);
    }, 0);

    return {
      respawnSeconds,
      gameFps,
      windowFps,
      timeInSeconds,
      fps: gameFps,
      tps: windowFps,
      maxFrames,
      inputs,
      times,
      values,
    };
}

function valueKRaw(value, skillLevel, tps, kc, maxFrames) {
    if (value === null) {
      if (kc <= 0) {
        return null;
      }
      return Math.max(((maxFrames + 1) / 2) * (skillLevel / tps), 0);
    }

    const normalizedValue = value === 0 ? 1 : value;
    return Math.max((normalizedValue / 2) * (skillLevel / tps), 0);
}

function inputProbability(value, skillLevel, tps, multiplier, kc, maxFrames) {
    const kRaw = valueKRaw(value, skillLevel, tps, kc, maxFrames);
    const probability = kRaw === null ? 1 : probabilityTwoSided(kRaw * multiplier);
    return clamp(probability, 0, 1);
}

function computeStats(run, skillLevel, constants) {
    if (!Number.isFinite(skillLevel) || skillLevel < 0) {
      throw new Error("Precision must be a number greater than or equal to 0.");
    }

    const kt = constants.kt ?? 0;
    const ku = constants.ku ?? 0;
    const kc = constants.kc ?? 0;
    const probabilities = [];
    let previousTime = 0;
    let previousInput = 0;

    run.inputs.forEach((input, index) => {
      const time = run.times[index];
      const nerveMultiplier = Math.exp(-kt * time);
      const fatigueMultiplier = Math.exp(-ku * input);

      let deltaTime = 1;
      if (input - previousInput !== 0) {
        deltaTime = (time - previousTime) / (input - previousInput) || 1;
      }

      const cpsMultiplier = 1 / (0.25 ** kc * Math.max(1, (2 / deltaTime) ** kc));
      const probability = inputProbability(
        run.values[index],
        skillLevel,
        run.tps,
        nerveMultiplier * fatigueMultiplier * cpsMultiplier,
        kc,
        run.maxFrames,
      );

      if (!Number.isFinite(probability)) {
        throw new Error("The selected constants produced an invalid probability. Check the input order and advanced settings.");
      }

      probabilities.push(probability);
      previousInput = input;
      previousTime = time;
    });

    let expectedTimePerAttempt = 0;
    let successProbability = 1;

    run.times.forEach((time, index) => {
      const probability = probabilities[index];
      expectedTimePerAttempt += time * successProbability * (1 - probability);
      successProbability *= probability;
    });

    expectedTimePerAttempt += run.times[run.times.length - 1] * successProbability;

    return {
      expectedTimePerAttempt,
      successProbability,
      expectedAttempts: successProbability > 0 ? 1 / successProbability : Infinity,
      expectedTotalTime: successProbability > 0 ? expectedTimePerAttempt / successProbability : Infinity,
    };
}
function solveSkill(run, targetSeconds, tolerance, maxIterations, constants) {
    const distance = (value) => (Number.isFinite(value) ? Math.abs(value - targetSeconds) : Infinity);
    const minimumCompletionTime = run.times[run.times.length - 1];
    if (targetSeconds <= minimumCompletionTime) {
      throw new Error(`Target time must be greater than the final input time (${minimumCompletionTime} seconds).`);
    }

    let low = 0;
    const lowStats = computeStats(run, low, constants);
    if (run.values.every((value) => value === null) && Number.isFinite(lowStats.expectedTotalTime) && lowStats.expectedTotalTime < targetSeconds) {
      throw new Error("This target time cannot be solved because every frame window is ignored. Enter at least one numeric frame window.");
    }

    let high = 100;
    let highStats = computeStats(run, high, constants);
    let expansionCount = 0;

    while ((!Number.isFinite(highStats.expectedTotalTime) || highStats.expectedTotalTime > targetSeconds) && expansionCount < 128) {
      high *= 2;
      highStats = computeStats(run, high, constants);
      expansionCount += 1;
    }

    if (!Number.isFinite(highStats.expectedTotalTime) || highStats.expectedTotalTime > targetSeconds) {
      throw new Error("The solver could not find a precision range for this target time.");
    }

    let bestSkill = high;
    let bestStats = highStats;
    let bestDistance = distance(highStats.expectedTotalTime);

    for (let iteration = 0; iteration < maxIterations && bestDistance > tolerance; iteration += 1) {
      const middle = (low + high) / 2;
      const middleStats = computeStats(run, middle, constants);
      const middleDistance = distance(middleStats.expectedTotalTime);

      if (middleDistance < bestDistance) {
        bestSkill = middle;
        bestStats = middleStats;
        bestDistance = middleDistance;
      }

      if (!Number.isFinite(middleStats.expectedTotalTime) || middleStats.expectedTotalTime > targetSeconds) {
        low = middle;
      } else {
        high = middle;
      }
    }

    return { skill: bestSkill, stats: bestStats, error: bestDistance };
}

function run_test(fixed=false)
{
    const sourceRows = [
        {
            input: 1,
            timePosition: 50,
            frameWindow: 20
        },
        {
            input: 2,
            timePosition: 95,
            frameWindow: 15
        },
        {
            input: 3,
            timePosition: 125,
            frameWindow: 8
        }
    ];

    const constants = {
        kt: 0,
        ku: 0,
        kc: 0,
    };

    // const constants = DEFAULT_CONSTANTS;
    const run = parseRun(sourceRows, {
                gameFps: 240,
                windowFps: 240,
                respawnSeconds: 0,
                timeInSeconds: false,
              });

    var result = null;
    if (fixed)
    {   /////Calc stats for fixed precision
        //TODO: write functions to check for minimum for windowFps and respawnSeconds (see parseRun())
        const skill = 100;
        result = computeStats(run, skill, constants);
    }else{  /////Solve precision for target time
        const targetSeconds = 86400;
        const tolerance = 1;
        const maxIterations = 240;
        result = solveSkill(run, targetSeconds, tolerance, maxIterations, constants);
    }
    console.log(result);
}

// run_test(false);

// })();