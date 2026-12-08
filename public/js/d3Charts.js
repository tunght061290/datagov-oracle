function  fnColor (pValue)
{

        l_colors=gAllObj["KeyVal"]["NodeColors"];
        if (pValue>=l_colors.length)
        {
            l_return=   l_colors[l_colors.length-1];
        } 
        else if (pValue<=0)
        {
            l_return=   l_colors[0];     
        }
        else 
        {
            l_return=   l_colors[pValue]; 
        }
        return l_return;
//= d3.scaleOrdinal(d3.schemeCategory10);
}


function fnDisplayDialog001()
{
    gDialog = $( "#divSrcDialog" ).dialog({
      autoOpen: true,
      height: 400,
      width: 400,
      modal: true,
      buttons: {
        "Save sources": function() {
          fnSysLog("Saving sources...");
        },
        Cancel: function() {
          dialog.dialog( "close" );
        }
      }
    });    
}

function fnGetDistanceStrength(pVal)
{
    l_JsonDistStrength={"distance":50,"strength":-6};
    if (pVal=="Table")
    {
        l_JsonDistStrength={"distance":300,"strength":-70};
    }
    else if (pVal=="PII")
    {
        l_JsonDistStrength={"distance":120,"strength":-40};
    } 
    return l_JsonDistStrength;
}
function fnDrawForcePieChart001 (pJson,pDiv)
{
    fnSysLog("pJson="+JSON.stringify(pJson));
    fnSysLog("pDiv="+pDiv);
    l_MySon=JSON.parse(JSON.stringify(pJson));
    l_div="#"+pDiv;
        var svg =
    //d3.select("svg"), 
      d3.select(l_div).append("svg")  
      .attr("width",$(l_div).attr("width"))
      .attr("height",$(l_div).attr("height")),
        width = 960,
        height = 800;

    l_JsonDistStrength=fnGetDistanceStrength(gAllObj["KeyVal"]["TreeType"]);    

    var simulation = d3.forceSimulation()
    
            .force("link", d3.forceLink()
                .id(function (d) {
                    return d.id;
                })
                .distance(l_JsonDistStrength.distance)
            )         
            .force("charge", d3.forceManyBody().strength(l_JsonDistStrength.strength))
            .force("center", d3.forceCenter(width / 2, height / 2));

        var link = svg.append("g")
                .attr("class","links")
                .selectAll("line")
                .data(l_MySon.links)
                .enter().append("line")
                .style("stroke",  function (d) {
                    l_class="#999";
                    fnSysLog("d:"+JSON.stringify(d));
                    if (d.linktype=="MAP_LINK")
                    {
                        l_class="rgba(245, 40, 145, 0.8)";
                    }
                    return l_class;
                }) 
                .style("color",  function (d) {
                    l_class="#999";
                    fnSysLog("d:"+JSON.stringify(d));
                    if (d.linktype=="MAP_LINK")
                    {
                        l_class="rgba(245, 40, 145, 0.8)";
                    }
                    return l_class;
                })                                  
                .attr("stroke-width", function (d) {
                    return Math.sqrt(d.value);
                });

        var node = svg.append("g")
                .attr("class", "nodes")
                .selectAll("g")
                .data(l_MySon.nodes)
                .enter()
                .append("g")
                .call(d3.drag()
                        .on("start", dragstarted)
                        .on("drag", dragged)
                        .on("end", dragended));

        /* Draw the respective pie chart for each node */
        node.each(function (d) {
            NodePieBuilder.drawNodePie(d3.select(this), d.pieChart, {
                parentNodeColor: fnColor(d.group),
                outerStrokeWidth: 12,
                showLabelText: true,
                labelSize: d.fontSize,
                labelStyle: d.fontStyle,
                labelText: d.desc,
                itemType: d.itemtype,
                labelColor: fnColor(d.group),
                radius:fnNvlJson(d,'radius',20)
            });
        });

        simulation
                .nodes(l_MySon.nodes)
                .on("tick", ticked);

        simulation.force("link")
                .links(l_MySon.links);

        function ticked() {
            link
                    .attr("x1", function (d) {
                        return d.source.x;
                    })
                    .attr("y1", function (d) {
                        return d.source.y;
                    })
                    .attr("x2", function (d) {
                        return d.target.x;
                    })
                    .attr("y2", function (d) {
                        return d.target.y;
                    });

            d3.selectAll("circle").attr("cx", function (d) {
                        return d.x;
                    })
                    .attr("cy", function (d) {
                        return d.y;
                    });

            d3.selectAll("text").attr("x", function (d) {
                        return d.x;
                    })
                    .attr("y", function (d) {
                        return d.y;
                    });
        }

    function dragstarted(d) {
        if (!d3.event.active) simulation.alphaTarget(0.3).restart();
        d.fx = d.x;
        d.fy = d.y;
    }

    function dragged(d) {
        d.fx = d3.event.x;
        d.fy = d3.event.y;
    }

    function dragended(d) {
        if (!d3.event.active) simulation.alphaTarget(0);
        d.fx = null;
        d.fy = null;
    }
}