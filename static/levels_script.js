////IMPORTANT: Assumes static/calculator.js and data/precision_data.js have been loaded.
////uses JQuery

//$.ajaxSetup({
//    async: false
//});

var jsonImport = null;

//Load JSON in data/precision_data.js
const precision_data = JSON.parse(precision_data_txt);

async function saveFileWithPicker(content, suggestedName = 'precision_data.js') {
  try {
    // Show the native "Save As" file picker
    const handle = await window.showSaveFilePicker({
      suggestedName: suggestedName,
      types: [{
        description: 'Javascript file',
        accept: { 'text/javascript': ['.js'] },
      }],
    });

    // Write the content to the selected file
    const writable = await handle.createWritable();
    await writable.write(content);
    await writable.close();
  } catch (err) {
    // Ignore error if the user simply clicked "Cancel"
    if (err.name !== 'AbortError') {
      console.error('Failed to save file:', err);
    }
  }
}

function validateInput(){

    //Hide all validation texts
    $(".import-validate-text").hide();

    var validationPassed = true;

    if ($("#level-name-input").val().trim() == ""){
        $("#import-validate-levelname").show();
        validationPassed = false;
    }

    if ($("#level-creator-input").val().trim() == ""){
       $("#import-validate-creator").show();
        validationPassed = false;
    }

    if (jsonImport == null)
    {
        $("#import-validate-file").show();
         validationPassed = false;
    }

    return validationPassed
}

function runCalculatorAndMakeUpdatedDataFile(){
    const constants = {
        kt: 0,
        ku: 0,
        kc: 0,
    };

    // const constants = DEFAULT_CONSTANTS;
    const run = parseRun(jsonImport.frameWindows,
        {
                gameFps: jsonImport.settings.gameFps,
                windowFps: jsonImport.settings.windowFps,
                respawnSeconds: jsonImport.settings.respawnSeconds,
                timeInSeconds:jsonImport.settings.timeUnit == "frames" ? false: true
              });

    //TODO: Have an advanced settings panel where we can set these?
    const targetSeconds = 86400;
    const tolerance = 1;
    const maxIterations = 240;
    const result = solveSkill(run, targetSeconds, tolerance, maxIterations, constants);
    // alert(result.skill);

    //Get metadata
    const levelName = $("#level-name-input").val().trim();
    // const creator = $("#level-creator-input").val().trim();
    // const difficulty = $("#level-diff-select").val().trim();
    // const rated = $("#level-rated-input").prop('checked');

    //Add new level to precision_data
    const level = precision_data.levels[levelName];

    if (level != null) {
        alert("Data for this level already exists! Delete first if you need to overwrite");
        return;
    }

    const levelData = {
        levelName: levelName,
        creator: $("#level-creator-input").val().trim(),
        difficulty: $("#level-diff-select").val().trim(),
        rated: $("#level-rated-input").prop('checked'),
        precision: result.skill,
        duration: jsonImport.frameWindows[jsonImport.frameWindows.length - 1].timePosition / jsonImport.settings.gameFps,
        created_time: Date.now()
    };

    precision_data.levels[levelName] = levelData;
    // console.log(precision_data);

    //Update summary stats

    var num_auto = 0;
    var num_easy = 0;
    var num_normal = 0;
    var num_hard = 0;
    var num_harder = 0;
    var num_insane = 0;
    var num_easy_demon = 0;
    var num_medium_demon = 0;
    var num_hard_demon = 0;
    var num_insane_demon = 0;
    var num_extreme_demon = 0;

    var min_precision = Number.MAX_SAFE_INTEGER;
    var max_precision = 0;
    var tot_precision = 0;
    var count = 0;

    $.each(precision_data.levels, function(key,value){
        switch(value.difficulty)
        {
            case "auto":
                num_auto++;
                break;
            case "easy":
                num_easy++;
                break;
            case "normal":
                num_normal++;
                break;
            case "hard":
                num_hard++;
                break;
            case "harder":
                num_harder++;
                break;
            case "insane":
                num_insane++;
                break;
            case "easy_demon":
                num_easy_demon++;
                break;
            case "medium_demon":
                num_medium_demon++;
                break;
            case "hard_demon":
                num_hard_demon++;
                break;
            case "insane_demon":
                num_insane_demon++;
                break;
            case "extreme_demon":
                num_extreme_demon++;
                break;
        }

        if (value.precision > max_precision) max_precision = value.precision;
        if (value.precision < min_precision) min_precision = value.precision;
        tot_precision += value.precision;
        count++;
    });

    precision_data.stats.num_levels = count;
    precision_data.stats.num_auto = num_auto;
    precision_data.stats.num_easy = num_easy;
    precision_data.stats.num_normal = num_normal;
    precision_data.stats.num_hard = num_hard;
    precision_data.stats.num_harder = num_harder;
    precision_data.stats.num_insane = num_insane;
    precision_data.stats.num_easy_demon = num_easy_demon;
    precision_data.stats.num_medium_demon = num_medium_demon;
    precision_data.stats.num_hard_demon = num_hard_demon;
    precision_data.stats.num_insane_demon = num_insane_demon;
    precision_data.stats.num_extreme_demon = num_extreme_demon;

    precision_data.stats.avg_precision = (tot_precision/count).toFixed(3);
    precision_data.stats.min_precision = min_precision.toFixed(3);
    precision_data.stats.max_precision = max_precision.toFixed(3);



    const dataOut = `
        var precision_data_txt=\`
            ${JSON.stringify(precision_data)}
        \`;
    `;
    saveFileWithPicker(dataOut);

    // window.location.reload();
}

///////////////////Begin JQuery shit
$(document).ready(function() {

    //Populate summary panel with precision_data stats.
    const stats = precision_data.stats;
    $("#level-stats").append( `
        <div class="four-grid-container">
            <div><b># of levels:</b></div> <div class="grid-item-number"><b>${stats.num_levels}</b></div><div>&nbsp;</div> <div>&nbsp;</div>
        
            <div># Auto:</div> <div class="grid-item-number">${stats.num_auto}</div><div>&nbsp;</div> <div>&nbsp;</div>
            
            <div># Easy:</div> <div class="grid-item-number">${stats.num_easy}</div>
            <div># Easy Demon:</div> <div class="grid-item-number">${stats.num_easy_demon}</div>
            
            <div># Normal:</div> <div class="grid-item-number">${stats.num_normal}</div>
            <div># Medium Demon:</div> <div class="grid-item-number">${stats.num_medium_demon}</div>
            
            <div># Hard:</div> <div class="grid-item-number">${stats.num_hard}</div>
            <div># Hard Demon:</div> <div class="grid-item-number">${stats.num_hard_demon}</div>
            
            <div># Harder:</div> <div class="grid-item-number">${stats.num_harder}</div>
            <div># Insane Demon:</div> <div class="grid-item-number">${stats.num_insane_demon}</div>
            
            <div># Insane:</div> <div class="grid-item-number">${stats.num_insane}</div>
            <div># Extreme Demon:</div> <div class="grid-item-number">${stats.num_extreme_demon}</div>

            <div>&nbsp;</div> <div>&nbsp;</div> <div>&nbsp;</div> <div>&nbsp;</div>    
            <div>Avg Precision:</div> <div class="grid-item-number">${stats.avg_precision}</div><div>&nbsp;</div> <div>&nbsp;</div>
            <div>Min Precision:</div> <div class="grid-item-number">${stats.min_precision}</div><div>&nbsp;</div> <div>&nbsp;</div>
            <div>Max Precision:</div> <div class="grid-item-number">${stats.max_precision}</div><div>&nbsp;</div> <div>&nbsp;</div>
        </div>
    `);

    $.each(precision_data.levels, function (key,value) {
        $("#level-table").append(
        `
            <tr>
                <td class="level-table-cell">${value.levelName}</td>
                <td class="level-table-cell">${value.difficulty}</td>
                <td class="level-table-cell">${value.creator}</td>
                <td class="level-table-cell">${value.duration.toFixed(2)}</td>
                <td class="level-table-cell">${value.precision.toFixed(3)}</td>
            </tr>
        `
        );
    });
       
    $("#import-button").click(function(){
        $("#import-div").show();
        $(this).css("background","#1F1E1E");
    });

    // $(document).on('change', '#import_file', function() {
    $("#import-file").on("change", async function(event){
        const file = $(this).prop('files')[0];
        const text = await file.text();
        jsonImport = JSON.parse(text);

    });

    $("#import-submit-button").click(function(){

        if (!validateInput()) return;
        runCalculatorAndMakeUpdatedDataFile();

    });

});
