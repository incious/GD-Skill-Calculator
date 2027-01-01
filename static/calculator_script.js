////IMPORTANT: Assumes static/calculator.js and data/precision_data.js have been loaded.
////uses jQuery

//$.ajaxSetup({
//    async: false
//});

//Load JSON in data/precision_data.js
const precision_data = JSON.parse(precision_data_txt);

///////////////////Begin JQuery shit
$(document).ready(function() {

    $.each(Object.keys(precision_data.levels).sort(), function(index,key){
        $("#calc-filter-dropdown-list").append( `
            <li class="calc-filter-dropdown-val">${key}</li>
        `);
    });

    const creator_set = new Set();
    $.each(precision_data.levels, function(key,value){
        creator_set.add(value.creator);
    });

    const sorted_creator_set = new Set([...creator_set].sort((a, b) => a.localeCompare(b)));
    // alert(sorted_creator_list.size);
    $.each(Array.from(sorted_creator_set), function(index,value){
        // alert(value);
        $("#calc-creator-dropdown-list").append( `
            <li class="calc-creator-dropdown-val">${value}</li>
        `);
    });

    //Hide dropdown content if other element clicked
    $(document).on("click", function(event) {

        //Show dropdown content if input clicked
        if (event.target.id === "filter-dropdown-input"){
            $(".filter-dropdown-content").show();
        }
        // Check if the click was NOT inside element of interest. Hide element if so.
        else if (!$(event.target).closest("#filter-dropdown-input").length) {
            $(".filter-dropdown-content").hide();
        }
                //Show dropdown content if input clicked
        if (event.target.id === "creator-dropdown-input"){
            $(".creator-dropdown-content").show();
        }
        // Check if the click was NOT inside element of interest. Hide element if so.
        else if (!$(event.target).closest("#creator-dropdown-input").length) {
            $(".creator-dropdown-content").hide();
        }
    });

    $("#filter-dropdown-input").on("keyup click", function() {
        //TODO: Convert this to jQuery
        const input = $(this);
        const filter = input.val().toUpperCase();
        const div = document.getElementById("calc-filter-dropdown-content");
        const li = div.getElementsByTagName("li");
        for (let i = 0; i < li.length; i++) {
            txtValue = li[i].textContent || li[i].innerText;
            if (txtValue.toUpperCase().indexOf(filter) > -1) {
                li[i].style.display = "";
            } else {
                li[i].style.display = "none";
            }
        }
    });

    $("#creator-dropdown-input").on("keyup click", function() {
        //TODO: Convert this to jQuery
        const input = $(this);
        const filter = input.val().toUpperCase();
        const div = document.getElementById("calc-creator-dropdown-content");
        const li = div.getElementsByTagName("li");
        for (let i = 0; i < li.length; i++) {
            txtValue = li[i].textContent || li[i].innerText;
            if (txtValue.toUpperCase().indexOf(filter) > -1) {
                li[i].style.display = "";
            } else {
                li[i].style.display = "none";
            }
        }
    });

    $(".calc-filter-dropdown-val").click(function(){
        // alert($(this).text());
        $("#filter-dropdown-input").val($(this).text());
    });
    $(".calc-creator-dropdown-val").click(function(){
        // alert($(this).text());
        $("#creator-dropdown-input").val($(this).text());
    });
});

