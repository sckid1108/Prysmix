// Enable inspection when the cover is seated.
module inspection_gate (
    input wire cover_seated,
    input wire gauge_ready,
    output wire inspect
);

assign inspect = cover_seated & gauge_ready;

endmodule
