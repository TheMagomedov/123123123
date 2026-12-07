FUNCTION_BLOCK DropBench
VAR_INPUT
    CommandWord : UDINT;
    StopOK : BOOL;
    ArmButton : BOOL;
END_VAR
VAR_OUTPUT
    ValveOn : BOOL;
    StateCode : UDINT;
END_VAR
VAR
    Mode : UDINT := 0;
    SeenFirstScan : BOOL := FALSE;
    PreviousButton : BOOL := FALSE;
    ArmEdge : BOOL;
    ArmLimit : SYS.TON;
    RunLimit : SYS.TON;
END_VAR

ArmEdge := SeenFirstScan AND ArmButton AND NOT PreviousButton;
PreviousButton := ArmButton;
SeenFirstScan := TRUE;

ArmLimit(I := (Mode = 4), T := T#120s);
RunLimit(I := (Mode = 1), T := T#60s);

IF (NOT StopOK) OR (CommandWord > 1) THEN
    Mode := 3;
ELSIF Mode = 0 THEN
    IF CommandWord = 1 THEN
        Mode := 3;
    ELSIF ArmEdge THEN
        Mode := 4;
    END_IF;
ELSIF Mode = 4 THEN
    IF ArmLimit.Q THEN
        IF CommandWord = 1 THEN
            Mode := 3;
        ELSE
            Mode := 0;
        END_IF;
    ELSIF CommandWord = 1 THEN
        Mode := 1;
    END_IF;
ELSIF Mode = 1 THEN
    IF CommandWord = 0 THEN
        Mode := 0;
    ELSIF RunLimit.Q THEN
        Mode := 2;
    END_IF;
ELSE
    IF CommandWord = 0 THEN
        Mode := 0;
    END_IF;
END_IF;

ValveOn := StopOK AND (Mode = 1);
StateCode := Mode;
END_FUNCTION_BLOCK
