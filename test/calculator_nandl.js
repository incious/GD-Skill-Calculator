(function () {
  "use strict";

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

  function numberFromInput(id, label, options = {}) {
    const input = document.getElementById(id);
    const value = Number(input.value);
    if (!Number.isFinite(value)) {
      throw new Error(`${label} must be a number.`);
    }
    if (options.minimum !== undefined && value < options.minimum) {
      throw new Error(`${label} must be at least ${options.minimum}.`);
    }
    if (options.maximum !== undefined && value > options.maximum) {
      throw new Error(`${label} must be no more than ${options.maximum}.`);
    }
    if (options.integer && !Number.isInteger(value)) {
      throw new Error(`${label} must be an integer.`);
    }
    return value;
  }

  function formatSignificant(value, maximumSignificantDigits = 5) {
    if (!Number.isFinite(value)) {
      return "âˆž";
    }
    return value.toLocaleString(undefined, {
      maximumSignificantDigits,
      minimumSignificantDigits: 1,
    });
  }

  function formatDuration(seconds) {
    if (!Number.isFinite(seconds)) {
      return "âˆž";
    }
    if (Math.abs(seconds) >= 3600) {
      return `${formatSignificant(seconds)} s (${formatSignificant(seconds / 3600)} h)`;
    }
    return `${formatSignificant(seconds)} s`;
  }

  function formatProbability(probability) {
    if (!Number.isFinite(probability)) {
      return "-";
    }
    return `${(probability * 100).toExponential(4)}%`;
  }

  function formatWholeNumber(value) {
    if (!Number.isFinite(value)) {
      return "âˆž";
    }
    return Math.round(value).toLocaleString(undefined, { maximumFractionDigits: 0 });
  }

  function setOperationState() {
    const operation = document.getElementById("calculator-operation").value;
    const isSolve = operation === "solve";
    document.querySelectorAll("[data-solve-setting]").forEach((field) => {
      field.classList.toggle("is-hidden", !isSolve);
    });
    document.querySelectorAll("[data-fixed-setting]").forEach((field) => {
      field.classList.toggle("is-hidden", isSolve);
    });
    document.querySelector(".calculate-button").textContent = isSolve ? "Calculate precision" : "Calculate stats";
  }

  function formatEditableNumber(value) {
    if (!Number.isFinite(value)) {
      return "";
    }

    const nearestInteger = Math.round(value);
    const integerTolerance = Math.max(1, Math.abs(value)) * 1e-8;
    if (Math.abs(value - nearestInteger) <= integerTolerance) {
      return String(Object.is(nearestInteger, -0) ? 0 : nearestInteger);
    }

    const rounded = Number(value.toPrecision(10));
    return String(Object.is(rounded, -0) ? 0 : rounded);
  }

  function getExactTimePosition(input) {
    const storedValue = input.dataset.exactValue;
    return Number(storedValue === undefined ? input.value : storedValue);
  }

  function formatTruncatedTimePosition(value) {
    if (!Number.isFinite(value)) {
      return "";
    }

    const normalizedValue = Number(formatEditableNumber(value));
    const truncatedValue = Math.trunc(normalizedValue * 1000) / 1000;
    return formatEditableNumber(truncatedValue);
  }

  function setTimePositionValue(input, value) {
    if (!Number.isFinite(value)) {
      input.dataset.exactValue = "";
      input.value = "";
      return;
    }

    const nearestInteger = Math.round(value);
    const machineTolerance = Math.max(1, Math.abs(value)) * Number.EPSILON * 8;
    const exactValue = Math.abs(value - nearestInteger) <= machineTolerance ? nearestInteger : value;
    input.dataset.exactValue = String(exactValue);
    input.value = formatTruncatedTimePosition(exactValue);
  }

  function setTimeInputState(convertRows = false) {
    const toggle = document.getElementById("calculator-use-frames");
    const useFrameNumbers = toggle.checked;
    const timeInSeconds = !useFrameNumbers;
    const gameFpsInput = document.getElementById("calculator-game-fps");
    const timeInputs = document.querySelectorAll("[data-time-position]");

    if (convertRows) {
      const gameFps = Number(gameFpsInput.value);
      if (!Number.isFinite(gameFps) || gameFps <= 0) {
        toggle.checked = !useFrameNumbers;
        document.getElementById("calculator-message").textContent = "Enter a Game FPS greater than 0 before converting time positions.";
        return;
      }

      const conversionFactor = useFrameNumbers ? gameFps : 1 / gameFps;
      timeInputs.forEach((input) => {
        if (input.value.trim()) {
          setTimePositionValue(input, getExactTimePosition(input) * conversionFactor);
        }
      });
      document.getElementById("calculator-message").textContent = "";
      document.getElementById("calculator-results").hidden = true;
    }

    timeInputs.forEach((input) => {
      input.step = useFrameNumbers ? "1" : "0.01";
    });
    gameFpsInput.disabled = timeInSeconds;
    gameFpsInput.closest(".number-stepper").querySelectorAll("button").forEach((button) => {
      button.disabled = timeInSeconds;
    });
    gameFpsInput.closest(".header-field").classList.toggle("is-disabled", timeInSeconds);
    document.getElementById("calculator-time-column-label").textContent = useFrameNumbers ? "Frame Number" : "Time (s)";
    updateInputRows();
  }

  function updateInputRows() {
    const rows = Array.from(document.querySelectorAll(".calculator-input-row"));
    const useFrameNumbers = document.getElementById("calculator-use-frames").checked;
    const timeFieldName = useFrameNumbers ? "frame number" : "time in seconds";
    rows.forEach((row, index) => {
      const rowNumber = index + 1;
      row.querySelector("[data-input-number]").setAttribute("aria-label", `Input number for row ${rowNumber}`);
      const timeInput = row.querySelector("[data-time-position]");
      timeInput.dataset.fieldName = timeFieldName;
      timeInput.setAttribute("aria-label", `${useFrameNumbers ? "Frame number" : "Time in seconds"} for row ${rowNumber}`);
      row.querySelector("[data-frame-window]").setAttribute("aria-label", `Frame window for row ${rowNumber}`);
      row.querySelector("[data-remove-input]").setAttribute("aria-label", `Remove input row ${rowNumber}`);
      row.querySelectorAll("[data-step-direction]").forEach((button) => {
        const fieldName = button.closest(".number-stepper").querySelector("input").dataset.fieldName;
        const direction = button.dataset.stepDirection === "up" ? "Increase" : "Decrease";
        button.setAttribute("aria-label", `${direction} ${fieldName} for row ${rowNumber}`);
      });
    });
  }

  function setupHeaderSteppers() {
    document.querySelectorAll("[data-header-step]").forEach((input) => {
      const stepper = input.closest(".number-stepper");
      stepper.querySelectorAll("[data-header-direction]").forEach((button) => {
        button.addEventListener("click", () => {
          if (input.disabled) {
            return;
          }
          const step = Number(input.dataset.headerStep);
          const direction = button.dataset.headerDirection === "up" ? 1 : -1;
          const currentValue = Number(input.value);
          const minimum = input.min === "" ? -Infinity : Number(input.min);
          const baseValue = Number.isFinite(currentValue) ? currentValue : 0;
          const nextValue = Math.max(minimum, baseValue + direction * step);
          input.value = formatEditableNumber(nextValue);
          input.dispatchEvent(new Event("input", { bubbles: true }));
          input.focus();
        });
      });
    });
  }

  function addInputRow(values = {}) {
    const rowsContainer = document.getElementById("calculator-input-rows");
    const row = document.createElement("div");
    row.className = "calculator-input-row";
    row.innerHTML = `
      <div class="number-stepper">
        <input data-input-number data-field-name="input number" type="number" step="1" placeholder="1" value="${values.input ?? ""}">
        <span class="stepper-buttons">
          <button data-step-direction="up" type="button">&#9650;</button>
          <button data-step-direction="down" type="button">&#9660;</button>
        </span>
      </div>
      <div class="number-stepper">
        <input data-time-position data-field-name="time position" type="number" step="1" placeholder="0" value="${values.timePosition ?? ""}">
        <span class="stepper-buttons">
          <button data-step-direction="up" type="button">&#9650;</button>
          <button data-step-direction="down" type="button">&#9660;</button>
        </span>
      </div>
      <div class="number-stepper">
        <input data-frame-window data-field-name="frame window" type="text" inputmode="decimal" data-step="1" placeholder="${IGNORED_WINDOW}" value="${values.frameWindow ?? IGNORED_WINDOW}">
        <span class="stepper-buttons">
          <button data-step-direction="up" type="button">&#9650;</button>
          <button data-step-direction="down" type="button">&#9660;</button>
        </span>
      </div>
      <button data-remove-input class="remove-input-button" type="button" title="Remove input">&times;</button>
    `;

    const timePositionInput = row.querySelector("[data-time-position]");
    if (timePositionInput.value.trim()) {
      setTimePositionValue(timePositionInput, Number(timePositionInput.value));
    }
    timePositionInput.addEventListener("input", () => {
      timePositionInput.dataset.exactValue = timePositionInput.value;
    });
    timePositionInput.addEventListener("blur", () => {
      const exactValue = getExactTimePosition(timePositionInput);
      if (Number.isFinite(exactValue)) {
        setTimePositionValue(timePositionInput, exactValue);
      }
    });

    row.querySelectorAll("[data-step-direction]").forEach((button) => {
      button.addEventListener("click", () => {
        const input = button.closest(".number-stepper").querySelector("input");
        const direction = button.dataset.stepDirection === "up" ? 1 : -1;
        const isFrameWindow = input.hasAttribute("data-frame-window");
        const isTimePosition = input.hasAttribute("data-time-position");
        const rawValue = input.value.trim();
        const numericValue = Number(rawValue);
        const exactTimeValue = isTimePosition ? getExactTimePosition(input) : NaN;
        const currentValue = Number.isFinite(exactTimeValue) ? exactTimeValue : (Number.isFinite(numericValue) ? numericValue : 0);
        const step = Number(input.step || input.dataset.step) || 1;

        if (isTimePosition) {
          setTimePositionValue(input, currentValue + direction * step);
        } else if (isFrameWindow && rawValue === IGNORED_WINDOW) {
          input.value = "1";
        } else if (isFrameWindow && direction < 0 && currentValue <= 1) {
          input.value = IGNORED_WINDOW;
        } else {
          input.value = formatEditableNumber(currentValue + direction * step);
        }
        if (!isTimePosition) {
          input.dispatchEvent(new Event("input", { bubbles: true }));
        }
        input.focus();
      });
    });

    row.querySelector("[data-remove-input]").addEventListener("click", () => {
      row.remove();
      updateInputRows();
      if (!rowsContainer.children.length) {
        document.getElementById("calculator-add-input").focus();
      }
    });

    rowsContainer.appendChild(row);
    updateInputRows();
    return row;
  }

  function getNextInputRowValues() {
    const rows = Array.from(document.querySelectorAll(".calculator-input-row"));
    if (!rows.length) {
      return { input: 1, timePosition: 0, frameWindow: IGNORED_WINDOW };
    }

    const previousRow = rows[rows.length - 1];
    const previousInput = Number(previousRow.querySelector("[data-input-number]").value);
    const previousTime = getExactTimePosition(previousRow.querySelector("[data-time-position]"));
    const timeStep = document.getElementById("calculator-use-frames").checked ? 1 : 0.01;

    return {
      input: Number.isFinite(previousInput) ? previousInput + 1 : "",
      timePosition: Number.isFinite(previousTime) ? previousTime + timeStep : "",
      frameWindow: IGNORED_WINDOW,
    };
  }

  function collectInputRows() {
    const rowElements = Array.from(document.querySelectorAll(".calculator-input-row"));
    if (!rowElements.length) {
      throw new Error("Add at least one input row.");
    }

    return rowElements.map((row, index) => {
      const inputValue = row.querySelector("[data-input-number]").value.trim();
      const timeInput = row.querySelector("[data-time-position]");
      const timeValue = timeInput.value.trim();
      const windowValue = row.querySelector("[data-frame-window]").value.trim();
      if (!inputValue || !timeValue || !windowValue) {
        throw new Error(`Complete all three values in input row ${index + 1}.`);
      }

      const input = Number(inputValue);
      const timePosition = getExactTimePosition(timeInput);
      const frameWindow = Number(windowValue);
      const ignoredWindow = windowValue === IGNORED_WINDOW;
      if (!Number.isInteger(input)) {
        throw new Error(`Input number in row ${index + 1} must be an integer.`);
      }
      if (!Number.isFinite(timePosition) || (!ignoredWindow && (!Number.isFinite(frameWindow) || frameWindow < 0))) {
        throw new Error(`Time position must be a number and frame window must be a non-negative number or ${IGNORED_WINDOW} in row ${index + 1}.`);
      }

      return { input, timePosition, frameWindow: ignoredWindow ? IGNORED_WINDOW : frameWindow };
    });
  }

  function setTransferMessage(text, status = "success") {
    const message = document.getElementById("calculator-transfer-message");
    message.textContent = text;
    message.dataset.status = status;
    message.hidden = !text;
  }

  function normalizeImportedNumber(value, label, minimum) {
    const number = Number(value);
    if (!Number.isFinite(number) || number < minimum) {
      throw new Error(`${label} must be a number greater than or equal to ${minimum}.`);
    }
    return number;
  }

  function normalizeCalculatorImport(payload) {
    if (!payload || (typeof payload !== "object" && !Array.isArray(payload))) {
      throw new Error("The JSON file must contain an object or an array of frame-window rows.");
    }

    const sourceRows = Array.isArray(payload) ? payload : (payload.frameWindows ?? payload.inputs);
    if (!Array.isArray(sourceRows) || !sourceRows.length) {
      throw new Error("The JSON file must contain at least one frame-window row.");
    }

    const rows = sourceRows.map((row, index) => {
      if (!row || typeof row !== "object" || Array.isArray(row)) {
        throw new Error(`Frame-window row ${index + 1} must be an object.`);
      }

      const input = Number(row.input);
      const timePosition = Number(row.timePosition);
      const ignoredWindow = row.frameWindow === IGNORED_WINDOW;
      const frameWindow = ignoredWindow ? IGNORED_WINDOW : Number(row.frameWindow);

      if (!Number.isInteger(input)) {
        throw new Error(`Input number in imported row ${index + 1} must be an integer.`);
      }
      if (!Number.isFinite(timePosition)) {
        throw new Error(`Time position in imported row ${index + 1} must be a number.`);
      }
      if (!ignoredWindow && (!Number.isFinite(frameWindow) || frameWindow < 0)) {
        throw new Error(`Frame window in imported row ${index + 1} must be a non-negative number or ${IGNORED_WINDOW}.`);
      }

      return { input, timePosition, frameWindow };
    });

    const settings = {};
    const sourceSettings = Array.isArray(payload) ? null : payload.settings;
    if (sourceSettings !== undefined && (sourceSettings === null || typeof sourceSettings !== "object" || Array.isArray(sourceSettings))) {
      throw new Error("The JSON settings value must be an object.");
    }

    if (sourceSettings) {
      if (sourceSettings.gameFps !== undefined) {
        settings.gameFps = normalizeImportedNumber(sourceSettings.gameFps, "Game FPS", Number.EPSILON);
      }
      if (sourceSettings.windowFps !== undefined) {
        settings.windowFps = normalizeImportedNumber(sourceSettings.windowFps, "Window FPS", Number.EPSILON);
      }
      if (sourceSettings.respawnSeconds !== undefined) {
        settings.respawnSeconds = normalizeImportedNumber(sourceSettings.respawnSeconds, "Respawn time", 0);
      }
      if (sourceSettings.timeUnit !== undefined) {
        if (sourceSettings.timeUnit !== "seconds" && sourceSettings.timeUnit !== "frames") {
          throw new Error('Time unit must be either "seconds" or "frames".');
        }
        settings.timeUnit = sourceSettings.timeUnit;
      } else if (sourceSettings.useFrameNumbers !== undefined) {
        if (typeof sourceSettings.useFrameNumbers !== "boolean") {
          throw new Error("Use Frame Numbers must be true or false.");
        }
        settings.timeUnit = sourceSettings.useFrameNumbers ? "frames" : "seconds";
      }
    }

    return { rows, settings };
  }

  function createCalculatorExport() {
    const useFrameNumbers = document.getElementById("calculator-use-frames").checked;
    return {
      format: "nandl-calculator",
      version: 1,
      settings: {
        gameFps: numberFromInput("calculator-game-fps", "Game FPS", { minimum: Number.EPSILON }),
        windowFps: numberFromInput("calculator-window-fps", "Window FPS", { minimum: Number.EPSILON }),
        respawnSeconds: numberFromInput("calculator-respawn-time", "Respawn time", { minimum: 0 }),
        timeUnit: useFrameNumbers ? "frames" : "seconds",
      },
      frameWindows: collectInputRows(),
    };
  }

  function exportCalculatorJson() {
    try {
      const contents = JSON.stringify(createCalculatorExport(), null, 2);
      const url = URL.createObjectURL(new Blob([contents], { type: "application/json" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = "nandl-calculator.json";
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 0);
      setTransferMessage("Calculator data exported as JSON.");
    } catch (error) {
      setTransferMessage(error instanceof Error ? error.message : "The calculator data could not be exported.", "error");
    }
  }

  async function importCalculatorJson(file) {
    try {
      const payload = JSON.parse(await file.text());
      const imported = normalizeCalculatorImport(payload);
      const { settings } = imported;

      if (settings.gameFps !== undefined) {
        document.getElementById("calculator-game-fps").value = formatEditableNumber(settings.gameFps);
      }
      if (settings.windowFps !== undefined) {
        document.getElementById("calculator-window-fps").value = formatEditableNumber(settings.windowFps);
      }
      if (settings.respawnSeconds !== undefined) {
        document.getElementById("calculator-respawn-time").value = formatEditableNumber(settings.respawnSeconds);
      }
      if (settings.timeUnit !== undefined) {
        document.getElementById("calculator-use-frames").checked = settings.timeUnit === "frames";
      }

      document.getElementById("calculator-input-rows").replaceChildren();
      imported.rows.forEach((row) => addInputRow(row));
      setTimeInputState();
      document.getElementById("calculator-results").hidden = true;
      document.getElementById("calculator-message").textContent = "";
      setTransferMessage(`Imported ${imported.rows.length.toLocaleString()} frame-window row${imported.rows.length === 1 ? "" : "s"}.`);
    } catch (error) {
      setTransferMessage(error instanceof Error ? error.message : "The JSON file could not be imported.", "error");
    }
  }

  function renderResults(run, operation, skill, stats, targetSeconds, targetError) {
    const results = document.getElementById("calculator-results");
    document.getElementById("result-title").textContent = operation === "solve" ? "Required precision" : "Precision stats";
    document.getElementById("result-input-count").textContent = `${run.inputs.length.toLocaleString()} input${run.inputs.length === 1 ? "" : "s"}`;
    document.getElementById("result-skill").textContent = formatSignificant(skill);
    document.getElementById("result-total-time").textContent = formatDuration(stats.expectedTotalTime);
    document.getElementById("result-success").textContent = formatProbability(stats.successProbability);
    document.getElementById("result-attempts").textContent = formatWholeNumber(stats.expectedAttempts);
    document.getElementById("result-attempt-time").textContent = formatDuration(stats.expectedTimePerAttempt);

    const note = document.getElementById("result-target-error");
    if (operation === "solve") {
      note.textContent = Number.isFinite(targetError)
        ? `Target: ${formatDuration(targetSeconds)} Â· absolute error: ${formatDuration(targetError)}`
        : "The solver could not reach the target time.";
    } else {
      const timeMode = run.timeInSeconds ? "time positions in seconds" : `Game FPS: ${formatSignificant(run.gameFps)}`;
      note.textContent = `Window FPS: ${formatSignificant(run.windowFps)} Â· ${timeMode} Â· respawn: ${formatDuration(run.respawnSeconds)}`;
    }

    results.hidden = false;
  }

  function calculate(event) {
    event.preventDefault();
    const message = document.getElementById("calculator-message");
    const results = document.getElementById("calculator-results");
    message.textContent = "";

    try {
      const timeInSeconds = !document.getElementById("calculator-use-frames").checked;
      const gameFpsInputValue = Number(document.getElementById("calculator-game-fps").value);
      const run = parseRun(collectInputRows(), {
        gameFps: timeInSeconds && !Number.isFinite(gameFpsInputValue) ? 1 : gameFpsInputValue,
        windowFps: numberFromInput("calculator-window-fps", "Window FPS", { minimum: Number.EPSILON }),
        respawnSeconds: numberFromInput("calculator-respawn-time", "Respawn time", { minimum: 0 }),
        timeInSeconds,
      });
      const operation = document.getElementById("calculator-operation").value;
      const constants = {
        kt: document.getElementById("calculator-kt-enabled").checked
          ? numberFromInput("calculator-kt", "Nerve constant")
          : 0,
        ku: document.getElementById("calculator-ku-enabled").checked
          ? numberFromInput("calculator-ku", "Fatigue constant")
          : 0,
        kc: document.getElementById("calculator-kc-enabled").checked
          ? numberFromInput("calculator-kc", "CPS constant")
          : 0,
      };

      if (operation === "fixed") {
        const skill = numberFromInput("calculator-skill", "Precision", { minimum: 0 });
        const stats = computeStats(run, skill, constants);
        renderResults(run, operation, skill, stats, null, null);
      } else {
        const targetSeconds = numberFromInput("calculator-target", "Target time", { minimum: Number.EPSILON });
        const tolerance = numberFromInput("calculator-tolerance", "Tolerance", { minimum: Number.EPSILON });
        const maxIterations = numberFromInput("calculator-iterations", "Maximum iterations", {
          minimum: 1,
          maximum: 10000,
          integer: true,
        });
        const solution = solveSkill(
          run,
          targetSeconds,
          tolerance,
          maxIterations,
          constants,
        );
        renderResults(run, operation, solution.skill, solution.stats, targetSeconds, solution.error);
      }
    } catch (error) {
      results.hidden = true;
      message.textContent = error instanceof Error ? error.message : "The calculation could not be completed.";
    }
  }

  function setupCalculator() {
    const form = document.getElementById("precision-calculator");
    if (!form) {
      return;
    }

    document.getElementById("calculator-operation").addEventListener("change", setOperationState);
    setupHeaderSteppers();
    const importFileInput = document.getElementById("calculator-import-file");
    document.getElementById("calculator-import").addEventListener("click", () => importFileInput.click());
    document.getElementById("calculator-export").addEventListener("click", exportCalculatorJson);
    importFileInput.addEventListener("change", () => {
      const file = importFileInput.files[0];
      if (file) {
        void importCalculatorJson(file);
      }
      importFileInput.value = "";
    });
    document.getElementById("calculator-use-frames").addEventListener("change", () => setTimeInputState(true));
    ["kt", "ku", "kc"].forEach((constantName) => {
      const toggle = document.getElementById(`calculator-${constantName}-enabled`);
      const input = document.getElementById(`calculator-${constantName}`);
      const updateConstantState = () => {
        input.disabled = !toggle.checked;
      };
      toggle.addEventListener("change", updateConstantState);
      updateConstantState();
    });
    document.getElementById("calculator-add-input").addEventListener("click", () => {
      const row = addInputRow(getNextInputRowValues());
      setTimeInputState();
      row.querySelector("[data-input-number]").focus();
    });
    form.addEventListener("submit", calculate);
    addInputRow(getNextInputRowValues());
    setOperationState();
    setTimeInputState();
  }

  window.PrecisionCalculator = {
    DEFAULT_CONSTANTS,
    parseRun,
    computeStats,
    solveSkill,
  };

  setupCalculator();
})();
