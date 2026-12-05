// Protocol code tables for the record field view (APIARY#4373): the numbers
// and enum names sensors and Zeek write, each with the name an operator
// reads. Pure data, so a table is checked once and shared by every decoder.
//
// Sources: the Modbus Application Protocol v1.1b3; Zeek's base/protocols
// consts (modbus, dnp3, conn) and the CISA ICSNPP analyzers (s7comm, bacnet,
// enip, iec104); IEC 60870-5-101/104; IEEE 1815 (DNP3); ASHRAE 135 (BACnet);
// RFC 1035/6895 (DNS); RFC 9110 (HTTP); RFC 3261 (SIP); p0f v3 and JA4+.

/** A code's name and, where the name alone does not say it, what it means. */
export type CodeName = { name: string; note?: string }

// ---- Modbus ---------------------------------------------------------------

export const MODBUS_FUNCTIONS: Record<number, CodeName> = {
  1: { name: 'Read Coils', note: 'reads on/off outputs (coils)' },
  2: { name: 'Read Discrete Inputs', note: 'reads on/off inputs' },
  3: {
    name: 'Read Holding Registers',
    note: 'reads 16-bit read/write registers: setpoints, configuration, values',
  },
  4: {
    name: 'Read Input Registers',
    note: 'reads 16-bit read-only registers: measurements',
  },
  5: { name: 'Write Single Coil', note: 'switches one output on or off' },
  6: { name: 'Write Single Register', note: 'writes one register' },
  7: { name: 'Read Exception Status', note: 'serial line only' },
  8: {
    name: 'Diagnostics',
    note: 'serial line only; sub-functions restart or put the device in listen-only mode',
  },
  9: { name: 'Program (484)', note: 'Modicon 484 programming' },
  10: { name: 'Poll (484)', note: 'Modicon 484 programming' },
  11: { name: 'Get Comm Event Counter' },
  12: { name: 'Get Comm Event Log' },
  13: { name: 'Program (584/984)', note: 'Modicon programming' },
  14: { name: 'Poll (584/984)', note: 'Modicon programming' },
  15: { name: 'Write Multiple Coils', note: 'switches several outputs' },
  16: { name: 'Write Multiple Registers', note: 'writes several registers' },
  17: {
    name: 'Report Server ID',
    note: 'asks the device who it is (Report Slave ID)',
  },
  18: { name: 'Program (884/U84)', note: 'Modicon programming' },
  19: { name: 'Reset Comm Link (884/U84)' },
  20: { name: 'Read File Record' },
  21: { name: 'Write File Record' },
  22: {
    name: 'Mask Write Register',
    note: 'changes single bits of a register',
  },
  23: { name: 'Read/Write Multiple Registers' },
  24: { name: 'Read FIFO Queue' },
  40: { name: 'Program (Concept)', note: 'Schneider Concept programming' },
  43: {
    name: 'Encapsulated Interface Transport',
    note: 'carries a MEI request, usually Read Device Identification (vendor, product, version)',
  },
  90: { name: 'Unity/UMAS', note: 'Schneider Unity programming protocol' },
  125: { name: 'Firmware Replacement' },
  126: { name: 'Program (584/984-2)' },
  127: { name: 'Report Local Address' },
}

/** Zeek's Modbus function names (base/protocols/modbus/consts.zeek). */
export const MODBUS_ZEEK_NAMES: Record<string, number> = {
  READ_COILS: 1,
  READ_DISCRETE_INPUTS: 2,
  READ_HOLDING_REGISTERS: 3,
  READ_INPUT_REGISTERS: 4,
  WRITE_SINGLE_COIL: 5,
  WRITE_SINGLE_REGISTER: 6,
  READ_EXCEPTION_STATUS: 7,
  DIAGNOSTICS: 8,
  PROGRAM_484: 9,
  POLL_484: 10,
  GET_COMM_EVENT_COUNTER: 11,
  GET_COMM_EVENT_LOG: 12,
  PROGRAM_584_984: 13,
  POLL_584_984: 14,
  WRITE_MULTIPLE_COILS: 15,
  WRITE_MULTIPLE_REGISTERS: 16,
  REPORT_SLAVE_ID: 17,
  PROGRAM_884_U84: 18,
  RESET_COMM_LINK_884_U84: 19,
  READ_FILE_RECORD: 20,
  WRITE_FILE_RECORD: 21,
  MASK_WRITE_REGISTER: 22,
  READ_WRITE_MULTIPLE_REGISTERS: 23,
  READ_FIFO_QUEUE: 24,
  PROGRAM_CONCEPT: 40,
  ENCAP_INTERFACE_TRANSPORT: 43,
  FIRMWARE_REPLACEMENT: 125,
  PROGRAM_584_984_2: 126,
  REPORT_LOCAL_ADDRESS: 127,
}

export const MODBUS_EXCEPTIONS: Record<number, CodeName> = {
  1: {
    name: 'Illegal Function',
    note: 'the device does not support this function',
  },
  2: {
    name: 'Illegal Data Address',
    note: 'the address range does not exist on the device',
  },
  3: {
    name: 'Illegal Data Value',
    note: 'a value in the request is not allowed',
  },
  4: {
    name: 'Server Device Failure',
    note: 'the device failed while acting on the request (Slave Device Failure)',
  },
  5: { name: 'Acknowledge', note: 'accepted; a long operation is running' },
  6: {
    name: 'Server Device Busy',
    note: 'busy with a long command; retry later',
  },
  8: { name: 'Memory Parity Error' },
  10: { name: 'Gateway Path Unavailable' },
  11: { name: 'Gateway Target Failed to Respond' },
}

export const MODBUS_EXCEPTION_NAMES: Record<string, number> = {
  ILLEGAL_FUNCTION: 1,
  ILLEGAL_DATA_ADDRESS: 2,
  ILLEGAL_DATA_VALUE: 3,
  SLAVE_DEVICE_FAILURE: 4,
  ACKNOWLEDGE: 5,
  SLAVE_DEVICE_BUSY: 6,
  MEMORY_PARITY_ERROR: 8,
  GATEWAY_PATH_UNAVAILABLE: 10,
  GATEWAY_TARGET_DEVICE_FAILED_TO_RESPOND: 11,
}

/** Read Device Identification object ids (MEI 14). */
export const MODBUS_DEVICE_OBJECTS: Record<number, string> = {
  0: 'Vendor name',
  1: 'Product code',
  2: 'Major/minor revision',
  3: 'Vendor URL',
  4: 'Product name',
  5: 'Model name',
  6: 'User application name',
}

export const MODBUS_DEVICE_ID_CODES: Record<number, string> = {
  1: 'Basic identification, stream access',
  2: 'Regular identification, stream access',
  3: 'Extended identification, stream access',
  4: 'One specific object',
}

// ---- DNP3 -----------------------------------------------------------------

export const DNP3_FUNCTIONS: Record<number, CodeName> = {
  0: { name: 'Confirm' },
  1: { name: 'Read', note: 'reads points (status, measurements, counters)' },
  2: { name: 'Write' },
  3: {
    name: 'Select',
    note: 'first half of select-before-operate on a control',
  },
  4: {
    name: 'Operate',
    note: 'second half of select-before-operate: acts on the control',
  },
  5: {
    name: 'Direct Operate',
    note: 'acts on a control (breaker, valve) without a select step',
  },
  6: {
    name: 'Direct Operate, No Response',
    note: 'acts on a control and asks for no answer',
  },
  7: { name: 'Immediate Freeze' },
  8: { name: 'Immediate Freeze, No Response' },
  9: { name: 'Freeze and Clear' },
  10: { name: 'Freeze and Clear, No Response' },
  11: { name: 'Freeze at Time' },
  12: { name: 'Freeze at Time, No Response' },
  13: { name: 'Cold Restart', note: 'restarts the outstation completely' },
  14: { name: 'Warm Restart', note: 'restarts the outstation application' },
  15: { name: 'Initialize Data' },
  16: { name: 'Initialize Application' },
  17: { name: 'Start Application' },
  18: { name: 'Stop Application' },
  19: { name: 'Save Configuration' },
  20: { name: 'Enable Unsolicited Messages' },
  21: { name: 'Disable Unsolicited Messages' },
  22: { name: 'Assign Class' },
  23: {
    name: 'Delay Measurement',
    note: 'measures the link delay; a common first probe of a DNP3 scanner',
  },
  24: { name: 'Record Current Time' },
  25: { name: 'Open File' },
  26: { name: 'Close File' },
  27: { name: 'Delete File' },
  28: { name: 'Get File Info' },
  29: { name: 'Authenticate File' },
  30: { name: 'Abort File' },
  31: { name: 'Activate Configuration' },
  32: { name: 'Authentication Request' },
  33: { name: 'Authentication Error' },
  129: { name: 'Response' },
  130: { name: 'Unsolicited Response' },
  131: { name: 'Authentication Response' },
}

/** DNP3 data-link layer functions (primary to secondary). */
export const DNP3_LINK_FUNCTIONS: Record<string, CodeName> = {
  reset_link_states: {
    name: 'Reset Link States',
    note: 'link function 0: resets the link before confirmed data',
  },
  test_link_states: { name: 'Test Link States', note: 'link function 2' },
  confirmed_user_data: { name: 'Confirmed User Data', note: 'link function 3' },
  unconfirmed_user_data: {
    name: 'Unconfirmed User Data',
    note: 'link function 4: carries an application request',
  },
  request_link_status: {
    name: 'Request Link Status',
    note: 'link function 9: is anyone there? A typical discovery probe',
  },
  ack: { name: 'Acknowledge', note: 'secondary function 0' },
  nack: { name: 'Negative Acknowledge', note: 'secondary function 1' },
  link_status: { name: 'Link Status', note: 'secondary function 11' },
  not_supported: { name: 'Not Supported', note: 'secondary function 15' },
}

// ---- S7comm / COTP --------------------------------------------------------

export const S7_ROSCTR: Record<number, CodeName> = {
  1: { name: 'Job Request', note: 'a request from the client' },
  2: { name: 'Ack', note: 'acknowledgement without data' },
  3: {
    name: 'Ack-Data',
    note: 'acknowledgement with data: the answer to a job',
  },
  7: {
    name: 'User-Data',
    note: 'extended functions: CPU functions, SZL reads, block functions, time',
  },
}

export const S7_FUNCTIONS: Record<number, CodeName> = {
  0x00: { name: 'CPU services' },
  0x04: {
    name: 'Read Variable',
    note: 'reads memory: inputs, outputs, markers, data blocks',
  },
  0x05: { name: 'Write Variable', note: 'writes memory' },
  0x1a: {
    name: 'Request Download',
    note: 'starts writing a program block to the PLC',
  },
  0x1b: { name: 'Download Block' },
  0x1c: { name: 'Download Ended' },
  0x1d: {
    name: 'Start Upload',
    note: 'starts reading a program block from the PLC',
  },
  0x1e: { name: 'Upload' },
  0x1f: { name: 'End Upload' },
  0x28: {
    name: 'PI Service',
    note: 'program invocation: start, compress, copy RAM to ROM',
  },
  0x29: { name: 'PLC Stop', note: 'stops the PLC program' },
  0xf0: {
    name: 'Setup Communication',
    note: 'negotiates PDU size and parallel jobs; the first S7 message',
  },
}

/** User-Data function groups (the low nibble of 0x4X requests and 0x8X responses). */
export const S7_USERDATA_GROUPS: Record<number, string> = {
  0x0: 'Mode transition',
  0x1: 'Programmer commands',
  0x2: 'Cyclic data',
  0x3: 'Block functions',
  0x4: 'CPU functions',
  0x5: 'Security',
  0x6: 'PBC BSEND/BRECV',
  0x7: 'Time functions',
  0xf: 'NC programming',
}

/** System status list (SZL) ids an S7 scanner reads. */
export const S7_SZL: Record<number, string> = {
  0x0000: 'List of all SZL ids',
  0x0011: 'Module identification',
  0x0012: 'CPU characteristics',
  0x0013: 'User memory areas',
  0x0014: 'System areas',
  0x0015: 'Block types',
  0x001c: 'Component identification (name, serial, plant id)',
  0x0022: 'Interrupt status',
  0x0037: 'Ethernet details',
  0x0074: 'LED status',
  0x0091: 'Module status',
  0x0111: 'One module identification record',
  0x0131: 'Communication capabilities',
  0x0132: 'Communication status',
  0x0232: 'Protection level and key switch',
  0x0424: 'Current operating mode',
  0x0a00: 'Diagnostic buffer header',
  0x00a0: 'Diagnostic buffer',
  0x011c: 'One component identification record',
}

export const COTP_PDUS: Record<number, CodeName> = {
  0xe0: {
    name: 'Connection Request (CR)',
    note: 'opens the ISO transport connection under S7',
  },
  0xd0: { name: 'Connection Confirm (CC)' },
  0x80: { name: 'Disconnect Request (DR)' },
  0xc0: { name: 'Disconnect Confirm (DC)' },
  0xf0: { name: 'Data (DT)', note: 'carries an S7 PDU' },
  0x10: { name: 'Expedited Data (ED)' },
  0x20: { name: 'Expedited Data Ack (EA)' },
  0x50: { name: 'Reject (RJ)' },
  0x60: { name: 'Data Ack (AK)' },
  0x70: { name: 'TPDU Error (ER)' },
}

// ---- IEC 60870-5-104 ------------------------------------------------------

export const IEC104_TYPES: Record<number, CodeName> = {
  0: { name: 'not used' },
  1: { name: 'M_SP_NA_1', note: 'single-point information (on/off status)' },
  2: { name: 'M_SP_TA_1', note: 'single-point information with time tag' },
  3: {
    name: 'M_DP_NA_1',
    note: 'double-point information (breaker open/closed)',
  },
  4: { name: 'M_DP_TA_1', note: 'double-point information with time tag' },
  5: { name: 'M_ST_NA_1', note: 'step position (transformer tap)' },
  6: { name: 'M_ST_TA_1', note: 'step position with time tag' },
  7: { name: 'M_BO_NA_1', note: 'bitstring of 32 bits' },
  8: { name: 'M_BO_TA_1', note: 'bitstring of 32 bits with time tag' },
  9: { name: 'M_ME_NA_1', note: 'measured value, normalized' },
  10: { name: 'M_ME_TA_1', note: 'measured value, normalized, with time tag' },
  11: { name: 'M_ME_NB_1', note: 'measured value, scaled' },
  12: { name: 'M_ME_TB_1', note: 'measured value, scaled, with time tag' },
  13: { name: 'M_ME_NC_1', note: 'measured value, short floating point' },
  14: {
    name: 'M_ME_TC_1',
    note: 'measured value, short floating point, with time tag',
  },
  15: { name: 'M_IT_NA_1', note: 'integrated totals (counter)' },
  16: { name: 'M_IT_TA_1', note: 'integrated totals with time tag' },
  20: {
    name: 'M_PS_NA_1',
    note: 'packed single-point information with status change detection',
  },
  21: {
    name: 'M_ME_ND_1',
    note: 'measured value, normalized, without quality',
  },
  30: {
    name: 'M_SP_TB_1',
    note: 'single-point information with CP56Time2a time',
  },
  31: {
    name: 'M_DP_TB_1',
    note: 'double-point information with CP56Time2a time',
  },
  32: { name: 'M_ST_TB_1', note: 'step position with CP56Time2a time' },
  33: { name: 'M_BO_TB_1', note: 'bitstring of 32 bits with CP56Time2a time' },
  34: {
    name: 'M_ME_TD_1',
    note: 'measured value, normalized, with CP56Time2a time',
  },
  35: {
    name: 'M_ME_TE_1',
    note: 'measured value, scaled, with CP56Time2a time',
  },
  36: {
    name: 'M_ME_TF_1',
    note: 'measured value, short float, with CP56Time2a time',
  },
  37: { name: 'M_IT_TB_1', note: 'integrated totals with CP56Time2a time' },
  38: { name: 'M_EP_TD_1', note: 'protection equipment event with time' },
  39: {
    name: 'M_EP_TE_1',
    note: 'packed start events of protection equipment',
  },
  40: {
    name: 'M_EP_TF_1',
    note: 'packed output circuit information of protection equipment',
  },
  45: {
    name: 'C_SC_NA_1',
    note: 'single command: switches something on or off',
  },
  46: { name: 'C_DC_NA_1', note: 'double command: opens or closes a breaker' },
  47: { name: 'C_RC_NA_1', note: 'regulating step command (tap up/down)' },
  48: { name: 'C_SE_NA_1', note: 'set point command, normalized' },
  49: { name: 'C_SE_NB_1', note: 'set point command, scaled' },
  50: { name: 'C_SE_NC_1', note: 'set point command, short float' },
  51: { name: 'C_BO_NA_1', note: 'bitstring command' },
  58: { name: 'C_SC_TA_1', note: 'single command with time tag' },
  59: { name: 'C_DC_TA_1', note: 'double command with time tag' },
  60: { name: 'C_RC_TA_1', note: 'regulating step command with time tag' },
  61: {
    name: 'C_SE_TA_1',
    note: 'set point command, normalized, with time tag',
  },
  62: { name: 'C_SE_TB_1', note: 'set point command, scaled, with time tag' },
  63: {
    name: 'C_SE_TC_1',
    note: 'set point command, short float, with time tag',
  },
  64: { name: 'C_BO_TA_1', note: 'bitstring command with time tag' },
  70: { name: 'M_EI_NA_1', note: 'end of initialization' },
  100: {
    name: 'C_IC_NA_1',
    note: 'general interrogation: asks the station for every value it has',
  },
  101: { name: 'C_CI_NA_1', note: 'counter interrogation' },
  102: { name: 'C_RD_NA_1', note: 'read command' },
  103: { name: 'C_CS_NA_1', note: 'clock synchronization' },
  104: { name: 'C_TS_NA_1', note: 'test command' },
  105: { name: 'C_RP_NA_1', note: 'reset process' },
  106: { name: 'C_CD_NA_1', note: 'delay acquisition' },
  107: { name: 'C_TS_TA_1', note: 'test command with time tag' },
  110: { name: 'P_ME_NA_1', note: 'parameter of measured value, normalized' },
  111: { name: 'P_ME_NB_1', note: 'parameter of measured value, scaled' },
  112: { name: 'P_ME_NC_1', note: 'parameter of measured value, short float' },
  113: { name: 'P_AC_NA_1', note: 'parameter activation' },
  120: { name: 'F_FR_NA_1', note: 'file ready' },
  121: { name: 'F_SR_NA_1', note: 'section ready' },
  122: {
    name: 'F_SC_NA_1',
    note: 'call directory, select file, call file or section',
  },
  123: { name: 'F_LS_NA_1', note: 'last section, last segment' },
  124: { name: 'F_AF_NA_1', note: 'ack file, ack section' },
  125: { name: 'F_SG_NA_1', note: 'file segment' },
  126: { name: 'F_DR_TA_1', note: 'directory' },
  127: { name: 'F_SC_NB_1', note: 'query log, request archive file' },
}

export const IEC104_COT: Record<number, string> = {
  0: 'not used',
  1: 'periodic, cyclic',
  2: 'background scan',
  3: 'spontaneous',
  4: 'initialized',
  5: 'request or requested',
  6: 'activation',
  7: 'activation confirmation',
  8: 'deactivation',
  9: 'deactivation confirmation',
  10: 'activation termination',
  11: 'return information caused by a remote command',
  12: 'return information caused by a local command',
  13: 'file transfer',
  20: 'interrogated by station interrogation',
  37: 'requested by general counter request',
  44: 'unknown type identification',
  45: 'unknown cause of transmission',
  46: 'unknown common address of ASDU',
  47: 'unknown information object address',
}
for (let group = 1; group <= 16; group += 1)
  IEC104_COT[20 + group] = `interrogated by group ${group} interrogation`
for (let group = 1; group <= 4; group += 1)
  IEC104_COT[37 + group] = `requested by group ${group} counter request`

export const IEC104_U_FUNCTIONS: Record<string, string> = {
  STARTDT_ACT:
    'Start data transfer (activation): the client asks the station to start sending data',
  STARTDT_CON:
    'Start data transfer (confirmation): the station agreed to send data',
  STOPDT_ACT: 'Stop data transfer (activation)',
  STOPDT_CON: 'Stop data transfer (confirmation)',
  TESTFR_ACT:
    'Test frame (activation): a keep-alive asking whether the link is up',
  TESTFR_CON: 'Test frame (confirmation): the answer to a keep-alive',
}

export const IEC104_FORMATS: Record<string, string> = {
  I: 'I-format: numbered information transfer (carries an ASDU)',
  S: 'S-format: numbered supervisory acknowledgement',
  U: 'U-format: unnumbered control (start, stop, test)',
}

// ---- BACnet / ENIP --------------------------------------------------------

export const BACNET_PDU_TYPES: Record<string, string> = {
  CONFIRMED_REQUEST: 'Confirmed request: the sender expects an answer',
  UNCONFIRMED_REQUEST:
    'Unconfirmed request: no answer expected (broadcasts such as Who-Is)',
  SIMPLE_ACK: 'Simple acknowledgement: done, no data',
  COMPLEX_ACK: 'Complex acknowledgement: the answer, carrying data',
  SEGMENT_ACK: 'Segment acknowledgement',
  ERROR: 'Error',
  REJECT: 'Reject: the request was malformed',
  ABORT: 'Abort',
}

export const BACNET_SERVICES: Record<string, string> = {
  'who-is':
    'device discovery: asks every BACnet device to announce itself (I-Am)',
  'i-am': 'a device announcing its identity',
  'who-has': 'asks which device holds a named object',
  'i-have': 'answer to Who-Has',
  'read-property':
    'reads one property of an object, such as the device name or a sensor value',
  'read-property-multiple':
    'reads several properties at once; scanners use it to enumerate a device',
  'write-property': 'writes one property: changes a setpoint or output',
  'write-property-multiple': 'writes several properties at once',
  'reinitialize-device': 'restarts the device',
  'device-communication-control':
    'enables or disables the device’s communication',
  'subscribe-cov': 'subscribes to change-of-value notifications',
  'atomic-read-file': 'reads a file from the device',
  'atomic-write-file': 'writes a file to the device',
  'time-synchronization': 'sets the device clock',
}

export const BACNET_BVLC: Record<string, string> = {
  Original_Unicast_NPDU:
    'Original unicast: a message sent straight to one device',
  Original_Broadcast_NPDU:
    'Original broadcast: a message to every device on the network',
  Forwarded_NPDU: 'Forwarded by a BACnet broadcast management device',
  Register_Foreign_Device:
    'Registers as a foreign device to receive broadcasts',
  BVLC_Result: 'Result of a BVLC request',
  Distribute_Broadcast_To_Network: 'Asks a broadcast device to re-broadcast',
}

export const ENIP_COMMANDS: Record<number, CodeName> = {
  0x00: { name: 'NOP', note: 'no operation; keep-alive' },
  0x04: {
    name: 'List Services',
    note: 'which encapsulation services the device supports',
  },
  0x63: {
    name: 'List Identity',
    note: 'device discovery: vendor, product, serial and firmware',
  },
  0x64: { name: 'List Interfaces' },
  0x65: { name: 'Register Session', note: 'opens a session for CIP messaging' },
  0x66: { name: 'Unregister Session' },
  0x6f: {
    name: 'Send RR Data',
    note: 'request/response CIP message (explicit messaging)',
  },
  0x70: { name: 'Send Unit Data', note: 'connected CIP message' },
}

// ---- Zeek connection ------------------------------------------------------

export const ZEEK_CONN_STATES: Record<string, string> = {
  S0: 'Connection attempt seen, no reply',
  S1: 'Connection established, not terminated',
  SF: 'Normal establishment and termination',
  REJ: 'Connection attempt rejected',
  S2: 'Established; the originator tried to close, the responder never answered',
  S3: 'Established; the responder tried to close, the originator never answered',
  RSTO: 'Established; the originator aborted it with a reset',
  RSTR: 'The responder sent a reset',
  RSTOS0:
    'The originator sent a SYN and then a reset; no SYN-ACK from the responder',
  RSTRH:
    'The responder sent a SYN-ACK and then a reset; no SYN from the originator seen',
  SH: 'The originator sent a SYN and then a FIN; no SYN-ACK (half-open)',
  SHR: 'The responder sent a SYN-ACK and then a FIN; no SYN from the originator seen',
  OTH: 'No SYN seen: midstream traffic only',
}

/** Zeek conn history letters; upper case is the originator, lower case the responder. */
export const ZEEK_HISTORY: Record<string, string> = {
  s: 'SYN',
  h: 'SYN-ACK',
  a: 'ACK',
  d: 'data',
  f: 'FIN',
  r: 'reset',
  c: 'bad checksum',
  g: 'content gap',
  t: 'retransmission',
  w: 'zero window',
  i: 'inconsistent packet',
  q: 'multi-flag packet',
  x: 'large',
  n: 'not established',
  '^': 'direction flipped',
}

// ---- Suricata -------------------------------------------------------------

export const SURICATA_SEVERITY: Record<number, CodeName> = {
  1: { name: 'High', note: 'severity 1: the most serious class of rule' },
  2: { name: 'Medium', note: 'severity 2' },
  3: { name: 'Low', note: 'severity 3' },
  4: { name: 'Informational', note: 'severity 4' },
}

// ---- DNS / HTTP / SIP / TLS -----------------------------------------------

export const DNS_TYPES: Record<number, string> = {
  1: 'A',
  2: 'NS',
  5: 'CNAME',
  6: 'SOA',
  10: 'NULL',
  12: 'PTR',
  13: 'HINFO',
  15: 'MX',
  16: 'TXT',
  28: 'AAAA',
  29: 'LOC',
  33: 'SRV',
  35: 'NAPTR',
  39: 'DNAME',
  41: 'OPT',
  43: 'DS',
  46: 'RRSIG',
  47: 'NSEC',
  48: 'DNSKEY',
  52: 'TLSA',
  64: 'SVCB',
  65: 'HTTPS',
  99: 'SPF',
  252: 'AXFR (zone transfer)',
  255: 'ANY',
  257: 'CAA',
}

export const DNS_RCODES: Record<number, CodeName> = {
  0: { name: 'NOERROR', note: 'the query succeeded' },
  1: { name: 'FORMERR', note: 'the server could not parse the query' },
  2: { name: 'SERVFAIL', note: 'the server failed' },
  3: { name: 'NXDOMAIN', note: 'the name does not exist' },
  4: { name: 'NOTIMP', note: 'not implemented' },
  5: { name: 'REFUSED', note: 'the server refused to answer' },
}

export const DNS_FLAGS: Record<string, string> = {
  AA: 'Authoritative answer',
  TC: 'Truncated: the answer did not fit',
  RD: 'Recursion desired by the client',
  RA: 'Recursion available on the server',
  Z: 'Reserved bit',
}

export const HTTP_STATUS: Record<number, string> = {
  100: 'Continue',
  101: 'Switching Protocols',
  200: 'OK',
  201: 'Created',
  202: 'Accepted',
  204: 'No Content',
  206: 'Partial Content',
  301: 'Moved Permanently',
  302: 'Found',
  303: 'See Other',
  304: 'Not Modified',
  307: 'Temporary Redirect',
  308: 'Permanent Redirect',
  400: 'Bad Request',
  401: 'Unauthorized',
  403: 'Forbidden',
  404: 'Not Found',
  405: 'Method Not Allowed',
  406: 'Not Acceptable',
  407: 'Proxy Authentication Required',
  408: 'Request Timeout',
  409: 'Conflict',
  410: 'Gone',
  411: 'Length Required',
  413: 'Content Too Large',
  414: 'URI Too Long',
  415: 'Unsupported Media Type',
  416: 'Range Not Satisfiable',
  418: "I'm a teapot",
  421: 'Misdirected Request',
  422: 'Unprocessable Content',
  429: 'Too Many Requests',
  431: 'Request Header Fields Too Large',
  451: 'Unavailable For Legal Reasons',
  499: 'Client Closed Request (the client gave up before the answer)',
  480: 'Temporarily Unavailable (SIP)',
  481: 'Call/Transaction Does Not Exist (SIP)',
  486: 'Busy Here (SIP)',
  487: 'Request Terminated (SIP)',
  500: 'Internal Server Error',
  501: 'Not Implemented',
  502: 'Bad Gateway',
  503: 'Service Unavailable',
  504: 'Gateway Timeout',
  505: 'HTTP Version Not Supported',
  603: 'Decline (SIP)',
}

export const TLS_VERSIONS: Record<string, string> = {
  SSLv2: 'SSL 2.0 (broken)',
  SSLv3: 'SSL 3.0 (broken)',
  TLSv10: 'TLS 1.0 (deprecated)',
  TLSv11: 'TLS 1.1 (deprecated)',
  TLSv12: 'TLS 1.2',
  TLSv13: 'TLS 1.3',
  DTLSv10: 'DTLS 1.0',
  DTLSv12: 'DTLS 1.2',
  DTLSv13: 'DTLS 1.3',
}

/** JA4 version digits. */
export const JA4_TLS: Record<string, string> = {
  '13': 'TLS 1.3',
  '12': 'TLS 1.2',
  '11': 'TLS 1.1',
  '10': 'TLS 1.0',
  s3: 'SSL 3.0',
  s2: 'SSL 2.0',
  d1: 'DTLS 1.0',
  d2: 'DTLS 1.2',
  d3: 'DTLS 1.3',
  '00': 'unknown',
}

/** TCP option kinds (JA4T, p0f). */
export const TCP_OPTIONS: Record<string, string> = {
  '0': 'end of list',
  '1': 'NOP',
  '2': 'MSS',
  '3': 'window scale',
  '4': 'SACK permitted',
  '5': 'SACK',
  '8': 'timestamps',
  '28': 'user timeout',
  '30': 'MPTCP',
  '34': 'TCP Fast Open',
  mss: 'MSS',
  sok: 'SACK permitted',
  sack: 'SACK',
  ts: 'timestamps',
  nop: 'NOP',
  ws: 'window scale',
  eol: 'end of list',
}

export const P0F_QUIRKS: Record<string, string> = {
  df: "don't fragment set",
  'id+': 'DF set but IP id non-zero',
  'id-': 'DF not set but IP id zero',
  ecn: 'explicit congestion notification',
  '0+': 'reserved IP bit set',
  flow: 'IPv6 flow label non-zero',
  seq: 'sequence number zero',
  'ack+': 'ACK number set without ACK flag',
  'ack-': 'ACK number zero with ACK flag',
  'uptr+': 'urgent pointer set without URG',
  'urgf+': 'URG flag',
  'pushf+': 'PUSH flag',
  'ts1-': 'own timestamp zero',
  'ts2+': 'peer timestamp set on the first SYN',
  'opt+': 'trailing data in options',
  exws: 'excessive window scale',
  bad: 'malformed options',
}

// ---- Sensors --------------------------------------------------------------

export const COWRIE_EVENTS: Record<string, string> = {
  'cowrie.session.connect': 'A client connected',
  'cowrie.session.closed': 'The session ended',
  'cowrie.session.params': 'The client’s terminal parameters',
  'cowrie.session.file_download':
    'The attacker downloaded a file (wget, curl, tftp)',
  'cowrie.session.file_download.failed': 'A download the attacker tried failed',
  'cowrie.session.file_upload': 'The attacker uploaded a file (scp, sftp)',
  'cowrie.login.success': 'A login the decoy accepted',
  'cowrie.login.failed': 'A login the decoy refused',
  'cowrie.command.input': 'A command the attacker typed',
  'cowrie.command.success': 'A command the emulated shell knew',
  'cowrie.command.failed': 'A command the emulated shell did not know',
  'cowrie.client.version': 'The SSH client’s version banner',
  'cowrie.client.kex': 'The SSH client’s key-exchange offer (HASSH)',
  'cowrie.client.fingerprint': 'The public key the client offered',
  'cowrie.client.size': 'The client’s terminal size',
  'cowrie.client.var': 'An environment variable the client sent',
  'cowrie.client.rekey_before_auth':
    'The client asked to re-key before logging in',
  'cowrie.client.malformed_packet': 'The client sent a malformed SSH packet',
  'cowrie.client.kex_unexpected': 'A key-exchange message out of order',
  'cowrie.direct-tcpip.request':
    'The client asked to tunnel a TCP connection through the decoy',
  'cowrie.direct-tcpip.data': 'Data sent through such a tunnel',
  'cowrie.log.closed': 'The terminal recording (TTY log) was closed',
  'cowrie.telnet.option': 'A telnet option negotiation',
  'cowrie.telnet.error': 'A telnet protocol error',
  'cowrie.telnet.exploit_attempt':
    'A telnet exploit attempt the decoy recognized',
  'elasticpot.recon': 'Reconnaissance against the Elasticsearch decoy',
  'elasticpot.attack': 'An attack request against the Elasticsearch decoy',
}

export const CONPOT_EVENTS: Record<string, string> = {
  NEW_CONNECTION: 'A client connected to the emulated device',
  CONNECTION_LOST: 'The client went away without closing',
  CONNECTION_CLOSED: 'The client closed the connection',
  CONNECTION_TERMINATED: 'The decoy closed the connection',
  GET_CHANNEL_AUTH_CAPABILITIES:
    'IPMI: asks which authentication types the BMC supports (a discovery probe)',
}

export const CONPOT_DATA_TYPES: Record<string, string> = {
  modbus: 'Modbus/TCP',
  s7comm: 'Siemens S7comm',
  IEC104: 'IEC 60870-5-104 (power grid telecontrol)',
  bacnet: 'BACnet (building automation)',
  enip: 'EtherNet/IP (CIP)',
  snmp: 'SNMP',
  ipmi: 'IPMI (server management)',
  guardian_ast: 'Guardian AST tank gauge (Veeder-Root)',
  kamstrup_protocol: 'Kamstrup smart meter protocol',
  kamstrup_management_protocol: 'Kamstrup meter management protocol',
  http: 'HTTP',
}

export const REPUTATION_LEVELS: Record<string, string> = {
  malicious: 'Known malicious: at least one feed lists the address as hostile',
  suspicious: 'Suspicious: some feeds report abuse',
  benign:
    'Known benign: a feed says this is legitimate infrastructure (a resolver, a CDN, a known scanner of good standing)',
  unknown: 'No feed had an opinion',
  scanner: 'A known internet-wide scanner',
}
