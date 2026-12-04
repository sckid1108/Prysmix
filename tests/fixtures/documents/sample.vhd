-- Enable inspection when the cover is seated.
library ieee;
use ieee.std_logic_1164.all;

entity inspection_gate is
  port (cover_seated, gauge_ready : in std_logic; inspect : out std_logic);
end entity;

architecture rtl of inspection_gate is
begin
  inspect <= cover_seated and gauge_ready;
end architecture;
