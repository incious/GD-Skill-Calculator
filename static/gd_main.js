////JQuery

//$.ajaxSetup({
//    async: false
//});

$(document).ready(function() {

    //Load JSON in data/precision_data.js
    const precision_data = JSON.parse(precision_data_txt);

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


       
    $("#import-button").click(function(){
        $("#import-div").show();
        $("#import-button").css("background","#1F1E1E");
    });

});
