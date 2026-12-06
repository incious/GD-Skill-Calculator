# Entry point to calculate is 'calculate precision' button push, which calls calculate() function (event listener added to button in setupCalculator(), line 850)
- run object is populated (dictionary?) - contains :
    - input row data
    - windowFPS
    - gameFPS
    - respawnTime
    - timeInSeconds- boolean - set to true to use time in seconds, false to frame numbers (should be false for us)
- computeStats() is called
    - params:
	- run
	- skillLevel
	- constants
    - returns:
	- expectedTimePerAttempt,
	- successProbability,
	- expectedAttempts: successProbability > 0 ? 1 / successProbability : Infinity,
	- expectedTotalTime: successProbability > 0 ? expectedTimePerAttempt / successProbability : Infinity,
		
# Functions to pop out:
- computeStats(run, skillLevel, constants)
- inputProbability(value, skillLevel, tps, multiplier, kc, maxFrames)- called by computeStats
- valueKRaw(value, skillLevel, tps, kc, maxFrames)
- probabilityTwoSided(k)
- clamp(value, minimum, maximum)
- erf(value)- called by probabilityTwoSided

- Look at collectInputRows() to see how input are collected (returns run object)

- Level metadata:
  - Name
  - Difficulty
  - Duration (get from data)
  - Precision (calced from data)
  - Creator
  - Rated?- checkbox
  - Date uploaded (timestamp)
  - User uploaded