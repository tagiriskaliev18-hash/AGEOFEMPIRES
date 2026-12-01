class_name NetManager
extends Node

signal lobby_updated(slots: Array, chat: Array)
signal match_start_received(config: Dictionary)
signal remote_command_received(cmd: Dictionary)
signal status_changed(msg: String)

const DEFAULT_PORT: int = 7777

var is_online: bool = false
var is_host: bool = false
var local_peer_id: int = 1
var local_slot: int = 0
var local_name: String = "Сёгун"
var lobby_slots: Array = []
var lobby_chat: Array = []
var _peer: ENetMultiplayerPeer

func _ready() -> void:
	multiplayer.peer_connected.connect(_on_peer_connected)
	multiplayer.peer_disconnected.connect(_on_peer_disconnected)
	multiplayer.connected_to_server.connect(_on_connected_to_server)
	multiplayer.connection_failed.connect(_on_connection_failed)

func get_lan_ips() -> Array[String]:
	var out: Array[String] = []
	for addr in IP.get_local_addresses():
		if addr.find(":") >= 0 or addr.begins_with("127.") or addr.begins_with("169.254."):
			continue
		out.append(addr)
	if out.is_empty():
		out.append("127.0.0.1")
	return out

func host_game(player_name: String, port: int = DEFAULT_PORT, player_count: int = 2) -> bool:
	leave()
	local_name = player_name if player_name.strip_edges() != "" else "Хост"
	_peer = ENetMultiplayerPeer.new()
	var err: Error = _peer.create_server(port, 5)
	if err != OK:
		status_changed.emit("Не удалось открыть порт %d (код %d)" % [port, err])
		return false
	multiplayer.multiplayer_peer = _peer
	is_online = true
	is_host = true
	local_peer_id = 1
	local_slot = 0
	lobby_chat.clear()
	lobby_slots = [
		{"slot": 0, "peer_id": 1, "name": local_name, "civ": "oda", "is_ai": false},
	]
	for i in range(1, clampi(player_count, 2, 5)):
		lobby_slots.append({"slot": i, "peer_id": 0, "name": "ИИ %s" % GameData.CIVS[GameData.CIV_ORDER[i]]["name"], "civ": GameData.CIV_ORDER[i], "is_ai": true})
	status_changed.emit("Сервер запущен · %s:%d (ENet UDP)" % [get_lan_ips()[0], port])
	lobby_updated.emit(lobby_slots, lobby_chat)
	return true

func join_game(ip: String, player_name: String, port: int = DEFAULT_PORT) -> bool:
	leave()
	local_name = player_name if player_name.strip_edges() != "" else "Гость"
	_peer = ENetMultiplayerPeer.new()
	var clean_ip: String = ip.strip_edges()
	if clean_ip == "":
		clean_ip = "127.0.0.1"
	var err: Error = _peer.create_client(clean_ip, port)
	if err != OK:
		status_changed.emit("Ошибка подключения к %s:%d" % [clean_ip, port])
		return false
	multiplayer.multiplayer_peer = _peer
	is_online = true
	is_host = false
	status_changed.emit("Подключение к %s:%d..." % [clean_ip, port])
	return true

func leave() -> void:
	if _peer:
		_peer.close()
		_peer = null
	multiplayer.multiplayer_peer = null
	is_online = false
	is_host = false
	local_slot = 0
	lobby_slots.clear()
	lobby_chat.clear()

func set_lobby_player_count(cnt: int) -> void:
	if not is_host:
		return
	cnt = clampi(cnt, 2, 5)
	while lobby_slots.size() > cnt:
		lobby_slots.pop_back()
	while lobby_slots.size() < cnt:
		var idx: int = lobby_slots.size()
		lobby_slots.append({"slot": idx, "peer_id": 0, "name": "ИИ %s" % GameData.CIVS[GameData.CIV_ORDER[idx]]["name"], "civ": GameData.CIV_ORDER[idx], "is_ai": true})
	_sync_lobby_to_all()

func set_slot_civ(slot: int, civ_id: String) -> void:
	if is_host:
		if slot >= 0 and slot < lobby_slots.size():
			lobby_slots[slot]["civ"] = civ_id
			_sync_lobby_to_all()
	elif is_online:
		rpc_id(1, "_rpc_request_civ", slot, civ_id)

func send_chat(text: String) -> void:
	var msg: String = text.strip_edges()
	if msg == "":
		return
	if is_host:
		lobby_chat.append("%s: %s" % [local_name, msg])
		_sync_lobby_to_all()
	elif is_online:
		rpc_id(1, "_rpc_chat", local_name, msg)

func host_launch_match() -> void:
	if not is_host:
		return
	var slot_civs: Array = []
	var human_teams: Array = []
	for s in lobby_slots:
		slot_civs.append(s["civ"])
		if not s["is_ai"]:
			human_teams.append(s["slot"])
	var seed_v: int = int(Time.get_unix_time_from_system()) % 99999
	var cfg: Dictionary = {
		"player_count": lobby_slots.size(),
		"slot_civs": slot_civs,
		"human_teams": human_teams,
		"seed": seed_v,
		"sandbox": false,
	}
	rpc("_rpc_start_match", cfg)

func send_command(cmd: Dictionary) -> void:
	if not is_online:
		remote_command_received.emit(cmd)
		return
	if is_host:
		rpc("_rpc_exec_command", cmd)
	else:
		rpc_id(1, "_rpc_client_command", cmd)

func _on_peer_connected(peer_id: int) -> void:
	if not is_host:
		return
	status_changed.emit("Игрок #%d подключился!" % peer_id)

func _on_peer_disconnected(peer_id: int) -> void:
	if not is_host:
		return
	for s in lobby_slots:
		if s["peer_id"] == peer_id:
			s["peer_id"] = 0
			s["is_ai"] = true
			s["name"] = "ИИ %s" % GameData.CIVS[s["civ"]]["name"]
	_sync_lobby_to_all()

func _on_connected_to_server() -> void:
	local_peer_id = multiplayer.get_unique_id()
	status_changed.emit("Подключено к серверу! Ожидание лобби...")
	rpc_id(1, "_rpc_register_player", local_name)

func _on_connection_failed() -> void:
	status_changed.emit("Не удалось подключиться к серверу.")
	leave()

func _sync_lobby_to_all() -> void:
	rpc("_rpc_lobby_state", lobby_slots, lobby_chat)

@rpc("any_peer", "reliable")
func _rpc_register_player(pname: String) -> void:
	if not is_host:
		return
	var pid: int = multiplayer.get_remote_sender_id()
	for s in lobby_slots:
		if s["is_ai"]:
			s["peer_id"] = pid
			s["is_ai"] = false
			s["name"] = pname
			lobby_chat.append("Система: %s присоединился к клану %d" % [pname, int(s["slot"]) + 1])
			_sync_lobby_to_all()
			return

@rpc("any_peer", "reliable")
func _rpc_request_civ(slot: int, civ_id: String) -> void:
	if is_host and slot >= 0 and slot < lobby_slots.size():
		lobby_slots[slot]["civ"] = civ_id
		_sync_lobby_to_all()

@rpc("any_peer", "reliable")
func _rpc_chat(sender: String, msg: String) -> void:
	if is_host:
		lobby_chat.append("%s: %s" % [sender, msg])
		_sync_lobby_to_all()

@rpc("authority", "call_local", "reliable")
func _rpc_lobby_state(slots: Array, chat: Array) -> void:
	lobby_slots = slots
	lobby_chat = chat
	var my_id: int = multiplayer.get_unique_id()
	for s in lobby_slots:
		if int(s["peer_id"]) == my_id:
			local_slot = int(s["slot"])
	lobby_updated.emit(lobby_slots, lobby_chat)

@rpc("authority", "call_local", "reliable")
func _rpc_start_match(cfg: Dictionary) -> void:
	var my_cfg: Dictionary = cfg.duplicate(true)
	my_cfg["local_team"] = local_slot
	match_start_received.emit(my_cfg)

@rpc("any_peer", "reliable")
func _rpc_client_command(cmd: Dictionary) -> void:
	if is_host:
		rpc("_rpc_exec_command", cmd)

@rpc("authority", "call_local", "reliable")
func _rpc_exec_command(cmd: Dictionary) -> void:
	remote_command_received.emit(cmd)
