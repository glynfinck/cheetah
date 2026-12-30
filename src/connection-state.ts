/** Connection states, readable by name (`STATES.connected`) or number. */
enum STATES {
  disconnected = 0,
  connected = 1,
  connecting = 2,
  disconnecting = 3,
  uninitialized = 99,
}

export default STATES;
