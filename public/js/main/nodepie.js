var DEFAULT_OPTIONS = {
    radius: 20,
    outerStrokeWidth: 10,
    parentNodeColor: 'blue',
    showPieChartBorder: true,
    pieChartBorderColor: 'white',
    pieChartBorderWidth: '2',
    showLabelText: false,
    labelText: 'text',
    labelColor: 'blue',
    numberText: '',
    numberColor: 'red'    
};

function getOptionOrDefault(key, options, defaultOptions) {
    defaultOptions = defaultOptions || DEFAULT_OPTIONS;
    if (options && key in options) {
        return options[key];
    }
    return defaultOptions[key];
}

function drawParentCircle(nodeElement, options) {
    var outerStrokeWidth = getOptionOrDefault('outerStrokeWidth', options);
    var radius = getOptionOrDefault('radius', options);
    var parentNodeColor = getOptionOrDefault('parentNodeColor', options);

    nodeElement.insert("circle")
        .attr("id", "parent-pie")
        .attr("r", radius)
        .attr("fill", function (d) {
            return parentNodeColor;
        })
        .attr("stroke", function (d) {
            return parentNodeColor;
        })
        .attr("stroke-width", outerStrokeWidth);
}

function drawNormalCircle(nodeElement, options) {
    
    var radius = getOptionOrDefault('radius', options);
    var parentNodeColor = getOptionOrDefault('parentNodeColor', options);

    nodeElement.insert("circle")
        .attr("id", "parent-pie")
        .attr("r", radius)
        .attr("fill", function (d) {
            return parentNodeColor;
        });
}

function drawPieChartBorder(nodeElement, options) {
    var radius = getOptionOrDefault('radius', options);
    var pieChartBorderColor = getOptionOrDefault('pieChartBorderColor', options);
    var pieChartBorderWidth = getOptionOrDefault('pieChartBorderWidth', options);

    nodeElement.insert("circle")
        .attr("r", radius)
        .attr("fill", 'transparent')
        .attr("stroke", pieChartBorderColor)
        .attr("stroke-width", pieChartBorderWidth);
}

function drawPieChart(nodeElement, percentages, options) {
    var radius = getOptionOrDefault('radius', options);
    var halfRadius = radius / 2;
    var halfCircumference = 2 * Math.PI * halfRadius;

    var percentToDraw = 0;
    for (var p in percentages) {
        percentToDraw += percentages[p].percent;

        nodeElement.insert('circle', '#parent-pie + *')
            .attr("r", halfRadius)
            .attr("fill", 'transparent')
            .style('stroke', fnColor(percentages[p].color))
            .style('stroke-width', radius)
            .style('stroke-dasharray',
                    halfCircumference * percentToDraw / 100
                    + ' '
                    + halfCircumference);
    }
}
function drawTitleNumber(nodeElement, options) {
    var radius = getOptionOrDefault('radius', options);
    var text = getOptionOrDefault('numberText', options);
    var textSize = getOptionOrDefault('numberSize', options);
    var textStyle = getOptionOrDefault('numberStyle', options);
    var color = getOptionOrDefault('numberColor', options);
    if (text=='')
    {
        return;
    }
    l_textSize="12px";
    l_fontStyle= "normal";
    l_fontWeight= "bold";
    if (textSize!="")
    {
        l_textSize=textSize;
    }
    if (textStyle=="B")
    {
        l_fontWeight="bold";
    }    
    if (textStyle=="I")
    {
        l_fontStyle="italic";
    }
    nodeElement.append("text")
        .text(String(text))
        .style("font-size", l_textSize)
        .style("font-weight", l_fontWeight)
        .style("font-style", l_fontStyle)
        .attr("fill", color)
        .attr("dy", -Math.max(radius,10));
}

function drawTitleText(nodeElement, options) {
    var radius = getOptionOrDefault('radius', options);
    var text = getOptionOrDefault('labelText', options);
    var textSize = getOptionOrDefault('labelSize', options);
    var textStyle = getOptionOrDefault('labelStyle', options);
    var text = getOptionOrDefault('labelText', options);
    var color = getOptionOrDefault('labelColor', options);

    l_textSize="8px";
    l_fontStyle= "normal";
    l_fontWeight= "normal";
    if (textSize!="")
    {
        l_textSize=textSize;
    }
    if (textStyle=="B")
    {
        l_fontWeight="bold";
    }    
    if (textStyle=="I")
    {
        l_fontStyle="italic";
    }
    nodeElement.append("text")
        .text(String(text))
        .style("font-size", l_textSize)
        .style("font-weight", l_fontWeight)
        .style("font-style", l_fontStyle)
        .attr("fill", color)
        .attr("dx", Math.max(radius * 1.5,10));
}

var NodePieBuilder = {
    drawNodePie: function (nodeElement, percentages, options) {
        l_itemType="FIELD";
        if (options.hasOwnProperty("itemType"))
        {
            l_itemType=options["itemType"];
        }
        
        
        //fnSysLog("l_itemType:"+l_itemType);
        //fnSysLog("options.labelText:"+options.labelText);
        if (l_itemType!="FIELD")
        {
            drawParentCircle(nodeElement, options);
            if (!percentages) return;
            drawPieChart(nodeElement, percentages, options);

            var showPieChartBorder = getOptionOrDefault('showPieChartBorder', options);
            if (showPieChartBorder) {
                drawPieChartBorder(nodeElement, options);
            }            
        }
        else
        {
            drawNormalCircle(nodeElement, options);
        }
        

        var showLabelText = getOptionOrDefault('showLabelText', options);
        if (showLabelText) {
            drawTitleNumber(nodeElement, options);
            drawTitleText(nodeElement, options);
        }
    }
};