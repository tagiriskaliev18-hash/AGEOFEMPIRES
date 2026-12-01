using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

[assembly: AssemblyTitle("OKAMI: Эпоха Сёгуната")]
[assembly: AssemblyProduct("OKAMI: Эпоха Сёгуната")]
[assembly: AssemblyCompany("OKAMI Studio")]
[assembly: AssemblyDescription("Лаунчер и локальный сервер для 3D стратегии OKAMI: Эпоха Сёгуната")]
[assembly: AssemblyVersion("1.0.0.0")]
[assembly: AssemblyFileVersion("1.0.0.0")]

namespace OkamiLauncher
{
    internal static class NativePerf
    {
        private const uint ES_CONTINUOUS = 0x80000000;
        private const uint ES_SYSTEM_REQUIRED = 0x00000001;
        private const uint ES_DISPLAY_REQUIRED = 0x00000002;
        private const int ProcessPowerThrottling = 4;
        private const uint PROCESS_POWER_THROTTLING_CURRENT_VERSION = 1;
        private const uint PROCESS_POWER_THROTTLING_EXECUTION_SPEED = 0x1;

        private static bool _timerPeriodEnabled;

        [StructLayout(LayoutKind.Sequential)]
        private struct PROCESS_POWER_THROTTLING_STATE
        {
            public uint Version;
            public uint ControlMask;
            public uint StateMask;
        }

        [DllImport("winmm.dll", ExactSpelling = true)]
        private static extern uint timeBeginPeriod(uint uPeriod);

        [DllImport("winmm.dll", ExactSpelling = true)]
        private static extern uint timeEndPeriod(uint uPeriod);

        [DllImport("kernel32.dll", ExactSpelling = true)]
        private static extern uint SetThreadExecutionState(uint esFlags);

        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern bool SetProcessInformation(
            IntPtr hProcess,
            int ProcessInformationClass,
            ref PROCESS_POWER_THROTTLING_STATE ProcessInformation,
            int ProcessInformationSize);

        public static void EnableRuntimePerf()
        {
            EnsureOwnHighPerfGpuPreference();

            try
            {
                if (!_timerPeriodEnabled && timeBeginPeriod(1) == 0)
                {
                    _timerPeriodEnabled = true;
                }
            }
            catch { }

            try
            {
                SetThreadExecutionState(ES_CONTINUOUS | ES_DISPLAY_REQUIRED | ES_SYSTEM_REQUIRED);
            }
            catch { }

            try
            {
                BoostProcessPerf(Process.GetCurrentProcess());
            }
            catch { }
        }

        public static void DisableRuntimePerf()
        {
            try
            {
                SetThreadExecutionState(ES_CONTINUOUS);
            }
            catch { }

            try
            {
                if (_timerPeriodEnabled)
                {
                    timeEndPeriod(1);
                    _timerPeriodEnabled = false;
                }
            }
            catch { }
        }

        public static void EnsureOwnHighPerfGpuPreference()
        {
            try
            {
                string exePath = Application.ExecutablePath;
                if (string.IsNullOrEmpty(exePath)) return;
                using (RegistryKey key = Registry.CurrentUser.CreateSubKey(@"Software\Microsoft\DirectX\UserGpuPreferences"))
                {
                    if (key != null)
                    {
                        key.SetValue(exePath, "GpuPreference=2;", RegistryValueKind.String);
                    }
                }
            }
            catch { }
        }

        public static void BoostProcessPerf(Process proc)
        {
            if (proc == null) return;
            try
            {
                if (proc.HasExited) return;

                try
                {
                    PROCESS_POWER_THROTTLING_STATE state = new PROCESS_POWER_THROTTLING_STATE();
                    state.Version = PROCESS_POWER_THROTTLING_CURRENT_VERSION;
                    state.ControlMask = PROCESS_POWER_THROTTLING_EXECUTION_SPEED;
                    state.StateMask = 0;
                    SetProcessInformation(
                        proc.Handle,
                        ProcessPowerThrottling,
                        ref state,
                        Marshal.SizeOf(typeof(PROCESS_POWER_THROTTLING_STATE)));
                }
                catch { }

                try
                {
                    proc.PriorityClass = ProcessPriorityClass.AboveNormal;
                }
                catch { }
            }
            catch { }
        }
    }

    internal static class JsonMini
    {
        public static string Escape(string s)
        {
            if (string.IsNullOrEmpty(s)) return "";
            StringBuilder sb = new StringBuilder(s.Length + 8);
            for (int i = 0; i < s.Length; i++)
            {
                char c = s[i];
                switch (c)
                {
                    case '"': sb.Append("\\\""); break;
                    case '\\': sb.Append("\\\\"); break;
                    case '\b': sb.Append("\\b"); break;
                    case '\f': sb.Append("\\f"); break;
                    case '\n': sb.Append("\\n"); break;
                    case '\r': sb.Append("\\r"); break;
                    case '\t': sb.Append("\\t"); break;
                    default:
                        if (c < ' ')
                        {
                            sb.Append("\\u");
                            sb.Append(((int)c).ToString("x4"));
                        }
                        else
                        {
                            sb.Append(c);
                        }
                        break;
                }
            }
            return sb.ToString();
        }

        private static int SkipWhitespace(string s, int pos)
        {
            while (pos < s.Length && char.IsWhiteSpace(s[pos])) pos++;
            return pos;
        }

        private static int ScanStringEnd(string s, int startQuote)
        {
            int i = startQuote + 1;
            while (i < s.Length)
            {
                char c = s[i];
                if (c == '\\')
                {
                    i += 2;
                    continue;
                }
                if (c == '"') return i;
                i++;
            }
            return -1;
        }

        private static int ScanValueEnd(string s, int start)
        {
            if (start >= s.Length) return -1;
            char first = s[start];
            if (first == '"')
            {
                int endQ = ScanStringEnd(s, start);
                return endQ >= 0 ? endQ + 1 : -1;
            }
            if (first == '{' || first == '[')
            {
                char open = first;
                char close = first == '{' ? '}' : ']';
                int depth = 0;
                int i = start;
                while (i < s.Length)
                {
                    char c = s[i];
                    if (c == '"')
                    {
                        int endQ = ScanStringEnd(s, i);
                        if (endQ < 0) return -1;
                        i = endQ + 1;
                        continue;
                    }
                    if (c == open) depth++;
                    else if (c == close)
                    {
                        depth--;
                        if (depth == 0) return i + 1;
                    }
                    i++;
                }
                return -1;
            }
            int p = start;
            while (p < s.Length && s[p] != ',' && s[p] != '}' && s[p] != ']' && !char.IsWhiteSpace(s[p]))
            {
                p++;
            }
            return p;
        }

        public static Dictionary<string, string> ParseTopLevel(string json)
        {
            Dictionary<string, string> map = new Dictionary<string, string>(StringComparer.Ordinal);
            if (string.IsNullOrEmpty(json)) return map;

            int i = SkipWhitespace(json, 0);
            if (i >= json.Length || json[i] != '{') return map;
            i++;

            while (i < json.Length)
            {
                i = SkipWhitespace(json, i);
                if (i >= json.Length || json[i] == '}') break;
                if (json[i] == ',')
                {
                    i++;
                    continue;
                }
                if (json[i] != '"') break;

                int keyEnd = ScanStringEnd(json, i);
                if (keyEnd < 0) break;
                string key = Unquote(json.Substring(i, keyEnd - i + 1));
                i = SkipWhitespace(json, keyEnd + 1);
                if (i >= json.Length || json[i] != ':') break;
                i = SkipWhitespace(json, i + 1);

                int valEnd = ScanValueEnd(json, i);
                if (valEnd <= i) break;
                map[key] = json.Substring(i, valEnd - i);
                i = valEnd;
            }
            return map;
        }

        public static string Unquote(string raw)
        {
            if (string.IsNullOrEmpty(raw)) return "";
            if (raw.Length < 2 || raw[0] != '"' || raw[raw.Length - 1] != '"') return raw;
            StringBuilder sb = new StringBuilder(raw.Length - 2);
            for (int i = 1; i < raw.Length - 1; i++)
            {
                char c = raw[i];
                if (c == '\\' && i + 1 < raw.Length - 1)
                {
                    i++;
                    char esc = raw[i];
                    switch (esc)
                    {
                        case '"': sb.Append('"'); break;
                        case '\\': sb.Append('\\'); break;
                        case '/': sb.Append('/'); break;
                        case 'b': sb.Append('\b'); break;
                        case 'f': sb.Append('\f'); break;
                        case 'n': sb.Append('\n'); break;
                        case 'r': sb.Append('\r'); break;
                        case 't': sb.Append('\t'); break;
                        case 'u':
                            if (i + 4 < raw.Length - 1)
                            {
                                string hex = raw.Substring(i + 1, 4);
                                int code;
                                if (int.TryParse(hex, System.Globalization.NumberStyles.HexNumber, null, out code))
                                {
                                    sb.Append((char)code);
                                    i += 4;
                                    break;
                                }
                            }
                            sb.Append('u');
                            break;
                        default: sb.Append(esc); break;
                    }
                }
                else
                {
                    sb.Append(c);
                }
            }
            return sb.ToString();
        }

        public static string GetString(Dictionary<string, string> fields, string key, string fallback)
        {
            string raw;
            if (!fields.TryGetValue(key, out raw) || string.IsNullOrEmpty(raw) || raw == "null")
            {
                return fallback;
            }
            if (raw[0] == '"') return Unquote(raw);
            return raw;
        }

        public static int GetInt(Dictionary<string, string> fields, string key, int fallback)
        {
            string raw;
            if (!fields.TryGetValue(key, out raw) || string.IsNullOrEmpty(raw)) return fallback;
            int val;
            if (int.TryParse(raw, out val)) return val;
            double d;
            if (double.TryParse(raw, System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out d))
            {
                return (int)d;
            }
            return fallback;
        }

        public static bool GetBool(Dictionary<string, string> fields, string key, bool fallback)
        {
            string raw;
            if (!fields.TryGetValue(key, out raw) || string.IsNullOrEmpty(raw)) return fallback;
            if (string.Equals(raw, "true", StringComparison.OrdinalIgnoreCase)) return true;
            if (string.Equals(raw, "false", StringComparison.OrdinalIgnoreCase)) return false;
            return fallback;
        }
    }

    internal sealed class MpSlot
    {
        public int Team;
        public string Name;
        public string Civ;
        public bool IsHuman;
        public bool IsHost;
        public bool Connected;
        public bool AiEnabled = true;

        public MpSlot Clone()
        {
            MpSlot s = new MpSlot();
            s.Team = Team;
            s.Name = Name;
            s.Civ = Civ;
            s.IsHuman = IsHuman;
            s.IsHost = IsHost;
            s.Connected = Connected;
            s.AiEnabled = AiEnabled;
            return s;
        }
    }

    internal sealed class MpPeer
    {
        public long Id;
        public TcpClient Client;
        public NetworkStream Stream;
        private readonly object _queueLock = new object();
        private readonly Queue<KeyValuePair<bool, byte[]>> _sendQueue = new Queue<KeyValuePair<bool, byte[]>>();
        private readonly AutoResetEvent _sendSignal = new AutoResetEvent(false);
        private Thread _writerThread;
        public int Team = -1;
        public bool IsHost;
        public string Name = "Игрок";
        public volatile bool Closed;

        public void StartWriter()
        {
            if (_writerThread != null) return;
            _writerThread = new Thread(WriterLoop);
            _writerThread.IsBackground = true;
            _writerThread.Start();
        }

        public void EnqueueFrameBytes(byte[] frame, bool isStateSync)
        {
            if (Closed || frame == null) return;
            lock (_queueLock)
            {
                if (Closed) return;
                if (isStateSync)
                {
                    int syncCount = 0;
                    foreach (KeyValuePair<bool, byte[]> item in _sendQueue)
                    {
                        if (item.Key) syncCount++;
                    }
                    if (syncCount >= 2)
                    {
                        int count = _sendQueue.Count;
                        for (int i = 0; i < count; i++)
                        {
                            KeyValuePair<bool, byte[]> item = _sendQueue.Dequeue();
                            if (!item.Key)
                            {
                                _sendQueue.Enqueue(item);
                            }
                        }
                    }
                }
                _sendQueue.Enqueue(new KeyValuePair<bool, byte[]>(isStateSync, frame));
            }
            try { _sendSignal.Set(); } catch { }
        }

        private void WriterLoop()
        {
            try
            {
                while (!Closed)
                {
                    byte[] frame = null;
                    lock (_queueLock)
                    {
                        if (_sendQueue.Count > 0)
                        {
                            frame = _sendQueue.Dequeue().Value;
                        }
                    }
                    if (frame == null)
                    {
                        _sendSignal.WaitOne(200);
                        continue;
                    }
                    try
                    {
                        Stream.Write(frame, 0, frame.Length);
                        bool queueEmpty;
                        lock (_queueLock)
                        {
                            queueEmpty = _sendQueue.Count == 0;
                        }
                        if (queueEmpty)
                        {
                            Stream.Flush();
                        }
                    }
                    catch
                    {
                        CloseQuiet();
                        break;
                    }
                }
            }
            catch
            {
                CloseQuiet();
            }
        }

        public void SendFrame(byte opcode, byte[] payload)
        {
            if (Closed) return;
            byte[] frame = WsCodec.EncodeFrame(opcode, payload);
            EnqueueFrameBytes(frame, false);
        }

        public void SendText(string text)
        {
            SendFrame(0x1, Encoding.UTF8.GetBytes(text));
        }

        public void CloseQuiet()
        {
            Closed = true;
            lock (_queueLock)
            {
                _sendQueue.Clear();
            }
            try { _sendSignal.Set(); } catch { }
            try { Client.Close(); } catch { }
        }
    }

    internal static class WsCodec
    {
        private const string WsMagic = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";

        public static string ComputeAcceptKey(string clientKey)
        {
            using (SHA1 sha1 = SHA1.Create())
            {
                byte[] input = Encoding.ASCII.GetBytes(clientKey.Trim() + WsMagic);
                byte[] hash = sha1.ComputeHash(input);
                return Convert.ToBase64String(hash);
            }
        }

        public static byte[] EncodeFrame(byte opcode, byte[] payload)
        {
            int len = payload != null ? payload.Length : 0;
            int headerLen = len < 126 ? 2 : (len <= 65535 ? 4 : 10);
            byte[] frame = new byte[headerLen + len];
            frame[0] = (byte)(0x80 | (opcode & 0x0F));

            if (len < 126)
            {
                frame[1] = (byte)len;
            }
            else if (len <= 65535)
            {
                frame[1] = 126;
                frame[2] = (byte)((len >> 8) & 0xFF);
                frame[3] = (byte)(len & 0xFF);
            }
            else
            {
                frame[1] = 127;
                ulong ulen = (ulong)len;
                for (int i = 0; i < 8; i++)
                {
                    frame[2 + i] = (byte)((ulen >> (56 - i * 8)) & 0xFF);
                }
            }

            if (len > 0)
            {
                Buffer.BlockCopy(payload, 0, frame, headerLen, len);
            }
            return frame;
        }

        private static bool ReadExact(Stream stream, byte[] buffer, int offset, int count)
        {
            int total = 0;
            while (total < count)
            {
                int n = stream.Read(buffer, offset + total, count - total);
                if (n <= 0) return false;
                total += n;
            }
            return true;
        }

        public static bool ReadNextFrame(
            Stream stream,
            out bool fin,
            out byte opcode,
            out byte[] payload)
        {
            fin = false;
            opcode = 0;
            payload = null;

            byte[] hdr = new byte[2];
            if (!ReadExact(stream, hdr, 0, 2)) return false;

            fin = (hdr[0] & 0x80) != 0;
            opcode = (byte)(hdr[0] & 0x0F);
            bool masked = (hdr[1] & 0x80) != 0;
            ulong payloadLen = (ulong)(hdr[1] & 0x7F);

            if (payloadLen == 126)
            {
                byte[] ext = new byte[2];
                if (!ReadExact(stream, ext, 0, 2)) return false;
                payloadLen = (ulong)((ext[0] << 8) | ext[1]);
            }
            else if (payloadLen == 127)
            {
                byte[] ext = new byte[8];
                if (!ReadExact(stream, ext, 0, 8)) return false;
                payloadLen = 0;
                for (int i = 0; i < 8; i++)
                {
                    payloadLen = (payloadLen << 8) | ext[i];
                }
            }

            if (payloadLen > 16UL * 1024UL * 1024UL) return false;

            byte[] mask = new byte[4];
            if (masked)
            {
                if (!ReadExact(stream, mask, 0, 4)) return false;
            }

            int len = (int)payloadLen;
            payload = new byte[len];
            if (len > 0)
            {
                if (!ReadExact(stream, payload, 0, len)) return false;
                if (masked)
                {
                    for (int i = 0; i < len; i++)
                    {
                        payload[i] ^= mask[i & 3];
                    }
                }
            }
            return true;
        }
    }

    internal sealed class MpRoom
    {
        private static readonly string[] DefaultCivs = { "oda", "takeda", "tokugawa", "iga", "uesugi" };

        private readonly object _sync = new object();
        private long _nextPeerId = 1;
        private long _hostId = -1;
        private int _playerCount = 2;
        private int _startingAge = 1;
        private bool _started;
        private List<MpSlot> _slots = BuildSlots(2, null);
        private readonly Dictionary<long, MpPeer> _peers = new Dictionary<long, MpPeer>();

        private static List<MpSlot> BuildSlots(int count, List<MpSlot> prev)
        {
            List<MpSlot> list = new List<MpSlot>(count);
            for (int t = 0; t < count; t++)
            {
                if (prev != null && t < prev.Count)
                {
                    list.Add(prev[t].Clone());
                }
                else
                {
                    MpSlot s = new MpSlot();
                    s.Team = t;
                    s.Name = t == 0 ? "Сёгун-Хост" : "ИИ Клан " + (t + 1);
                    s.Civ = DefaultCivs[t % DefaultCivs.Length];
                    s.IsHuman = false;
                    s.IsHost = false;
                    s.Connected = false;
                    s.AiEnabled = true;
                    list.Add(s);
                }
            }
            return list;
        }

        private string BuildLobbyJsonLocked()
        {
            StringBuilder sb = new StringBuilder(512);
            sb.Append("{\"playerCount\":");
            sb.Append(_playerCount);
            sb.Append(",\"startingAge\":");
            sb.Append(_startingAge);
            sb.Append(",\"started\":");
            sb.Append(_started ? "true" : "false");
            sb.Append(",\"slots\":[");
            for (int i = 0; i < _slots.Count; i++)
            {
                if (i > 0) sb.Append(',');
                MpSlot sl = _slots[i];
                sb.Append("{\"team\":");
                sb.Append(sl.Team);
                sb.Append(",\"name\":\"");
                sb.Append(JsonMini.Escape(sl.Name));
                sb.Append("\",\"civ\":\"");
                sb.Append(JsonMini.Escape(sl.Civ));
                sb.Append("\",\"isHuman\":");
                sb.Append(sl.IsHuman ? "true" : "false");
                sb.Append(",\"isHost\":");
                sb.Append(sl.IsHost ? "true" : "false");
                sb.Append(",\"connected\":");
                sb.Append(sl.Connected ? "true" : "false");
                sb.Append(",\"aiEnabled\":");
                sb.Append(sl.AiEnabled ? "true" : "false");
                sb.Append('}');
            }
            sb.Append("]}");
            return sb.ToString();
        }

        private void BroadcastLocked(string jsonText, long exceptPeerId)
        {
            BroadcastLocked(jsonText, exceptPeerId, false);
        }

        private void BroadcastLocked(string jsonText, long exceptPeerId, bool isStateSync)
        {
            byte[] frame = WsCodec.EncodeFrame(0x1, Encoding.UTF8.GetBytes(jsonText));
            foreach (KeyValuePair<long, MpPeer> kv in _peers)
            {
                if (kv.Key == exceptPeerId) continue;
                MpPeer peer = kv.Value;
                if (peer.Closed) continue;
                peer.EnqueueFrameBytes(frame, isStateSync);
            }
        }

        private void BroadcastLobbyLocked()
        {
            BroadcastLocked("{\"type\":\"lobby_state\",\"lobby\":" + BuildLobbyJsonLocked() + "}", -1);
        }

        public long AddPeer(TcpClient client, NetworkStream stream, out MpPeer peer)
        {
            lock (_sync)
            {
                long id = _nextPeerId++;
                peer = new MpPeer();
                peer.Id = id;
                peer.Client = client;
                peer.Stream = stream;
                peer.StartWriter();
                _peers[id] = peer;
                return id;
            }
        }

        public void HandleMessage(long peerId, string raw)
        {
            Dictionary<string, string> fields = JsonMini.ParseTopLevel(raw);
            string msgType = JsonMini.GetString(fields, "type", "");
            if (string.IsNullOrEmpty(msgType)) return;

            lock (_sync)
            {
                MpPeer peer;
                if (!_peers.TryGetValue(peerId, out peer)) return;

                switch (msgType)
                {
                    case "host_open":
                    {
                        string name = JsonMini.GetString(fields, "name", "Сёгун-Хост");
                        if (name.Length > 20) name = name.Substring(0, 20);
                        string civ = JsonMini.GetString(fields, "civ", "oda");
                        int pCount = Clamp(JsonMini.GetInt(fields, "playerCount", 2), 2, 5);
                        int startAge = Clamp(JsonMini.GetInt(fields, "startingAge", 1), 1, 4);

                        _hostId = peerId;
                        _playerCount = pCount;
                        _startingAge = startAge;
                        _started = false;
                        _slots = BuildSlots(pCount, null);

                        MpSlot s0 = _slots[0];
                        s0.Name = name;
                        s0.Civ = civ;
                        s0.IsHuman = true;
                        s0.IsHost = true;
                        s0.Connected = true;
                        s0.AiEnabled = false;

                        peer.IsHost = true;
                        peer.Team = 0;
                        peer.Name = name;

                        string welcome = "{\"type\":\"welcome\",\"team\":0,\"isHost\":true,\"lobby\":" + BuildLobbyJsonLocked() + "}";
                        peer.SendText(welcome);
                        BroadcastLobbyLocked();
                        break;
                    }

                    case "join":
                    {
                        if (_hostId < 0)
                        {
                            peer.SendText("{\"type\":\"error\",\"message\":\"На этом сервере ещё не создана комната хоста.\"}");
                            return;
                        }
                        if (_started)
                        {
                            peer.SendText("{\"type\":\"error\",\"message\":\"Битва на сервере уже началась.\"}");
                            return;
                        }
                        int freeIdx = -1;
                        for (int i = 0; i < _slots.Count; i++)
                        {
                            if (!_slots[i].IsHuman && _slots[i].Team > 0)
                            {
                                freeIdx = i;
                                break;
                            }
                        }
                        if (freeIdx < 0)
                        {
                            peer.SendText("{\"type\":\"error\",\"message\":\"Все слоты игроков уже заняты.\"}");
                            return;
                        }

                        string name = JsonMini.GetString(fields, "name", "Самурай " + (freeIdx + 1));
                        if (name.Length > 20) name = name.Substring(0, 20);
                        MpSlot slot = _slots[freeIdx];
                        slot.Name = name;
                        slot.IsHuman = true;
                        slot.IsHost = false;
                        slot.Connected = true;

                        peer.IsHost = false;
                        peer.Team = slot.Team;
                        peer.Name = name;

                        string welcome = string.Format(
                            "{{\"type\":\"welcome\",\"team\":{0},\"isHost\":false,\"lobby\":{1}}}",
                            slot.Team,
                            BuildLobbyJsonLocked());
                        peer.SendText(welcome);
                        BroadcastLobbyLocked();
                        string chat = string.Format(
                            "{{\"type\":\"chat\",\"sender\":\"Система\",\"text\":\"{0} вошёл в лобби (Клан {1}).\"}}",
                            JsonMini.Escape(name),
                            slot.Team + 1);
                        BroadcastLocked(chat, -1);
                        break;
                    }

                    case "set_civ":
                    {
                        int t = JsonMini.GetInt(fields, "team", -1);
                        string civ = JsonMini.GetString(fields, "civ", "");
                        if (t < 0 || t >= _slots.Count || string.IsNullOrEmpty(civ)) return;
                        if (peer.IsHost || peer.Team == t)
                        {
                            _slots[t].Civ = civ;
                            BroadcastLobbyLocked();
                        }
                        break;
                    }

                    case "set_config":
                    case "update_lobby":
                    {
                        if (_hostId != peerId) return;
                        int nextCount = Clamp(JsonMini.GetInt(fields, "playerCount", _playerCount), 2, 5);
                        int nextAge = Clamp(JsonMini.GetInt(fields, "startingAge", _startingAge), 1, 4);
                        _playerCount = nextCount;
                        _startingAge = nextAge;
                        _slots = BuildSlots(nextCount, _slots);
                        BroadcastLobbyLocked();
                        break;
                    }

                    case "set_slot_ai":
                    {
                        if (_hostId != peerId) return;
                        int t = JsonMini.GetInt(fields, "team", -1);
                        if (t <= 0 || t >= _slots.Count) return;
                        MpSlot sl = _slots[t];
                        if (sl.IsHuman) return;
                        bool enabled = fields.ContainsKey("enabled")
                            ? JsonMini.GetBool(fields, "enabled", sl.AiEnabled)
                            : JsonMini.GetBool(fields, "aiEnabled", !sl.AiEnabled);
                        sl.AiEnabled = enabled;
                        sl.Name = enabled ? ("ИИ Клан " + (t + 1)) : ("Пустой слот " + (t + 1));
                        BroadcastLobbyLocked();
                        break;
                    }

                    case "remove_all_ai":
                    {
                        if (_hostId != peerId) return;
                        for (int i = 1; i < _slots.Count; i++)
                        {
                            MpSlot sl = _slots[i];
                            if (!sl.IsHuman)
                            {
                                sl.AiEnabled = false;
                                sl.Name = "Пустой слот " + (i + 1);
                            }
                        }
                        BroadcastLobbyLocked();
                        break;
                    }

                    case "chat":
                    {
                        string text = JsonMini.GetString(fields, "text", "").Trim();
                        if (string.IsNullOrEmpty(text)) return;
                        if (text.Length > 140) text = text.Substring(0, 140);
                        string chat = string.Format(
                            "{{\"type\":\"chat\",\"sender\":\"{0}\",\"text\":\"{1}\"}}",
                            JsonMini.Escape(peer.Name),
                            JsonMini.Escape(text));
                        BroadcastLocked(chat, -1);
                        break;
                    }

                    case "start_match":
                    {
                        if (_hostId != peerId) return;
                        _started = true;
                        string cfgRaw;
                        if (!fields.TryGetValue("config", out cfgRaw) || string.IsNullOrEmpty(cfgRaw))
                        {
                            cfgRaw = "{}";
                        }
                        string payload = string.Format(
                            "{{\"type\":\"start_match\",\"config\":{0},\"lobby\":{1}}}",
                            cfgRaw,
                            BuildLobbyJsonLocked());
                        BroadcastLocked(payload, -1);
                        break;
                    }

                    case "net_cmd":
                    case "cmd":
                    {
                        if (_hostId < 0 || peer.Team < 0) return;
                        MpPeer hostPeer;
                        string cmdRaw;
                        if (_peers.TryGetValue(_hostId, out hostPeer) &&
                            fields.TryGetValue("cmd", out cmdRaw) &&
                            !string.IsNullOrEmpty(cmdRaw))
                        {
                            string fwd = string.Format(
                                "{{\"type\":\"{0}\",\"team\":{1},\"cmd\":{2}}}",
                                msgType,
                                peer.Team,
                                cmdRaw);
                            hostPeer.SendText(fwd);
                        }
                        break;
                    }

                    case "state_sync":
                    {
                        if (_hostId != peerId) return;
                        BroadcastLocked(raw, peerId, true);
                        break;
                    }

                    case "net_ping":
                    {
                        string tRaw;
                        long tVal = 0;
                        if (fields.TryGetValue("t", out tRaw) && !string.IsNullOrEmpty(tRaw))
                        {
                            long.TryParse(tRaw, out tVal);
                        }
                        peer.SendText("{\"type\":\"net_pong\",\"t\":" + tVal.ToString(System.Globalization.CultureInfo.InvariantCulture) + "}");
                        break;
                    }

                    case "client_rtt":
                    {
                        if (_hostId < 0 || _hostId == peerId || peer.Team < 0) return;
                        MpPeer hostPeer;
                        if (_peers.TryGetValue(_hostId, out hostPeer))
                        {
                            int rtt = Clamp(JsonMini.GetInt(fields, "rtt", 0), 0, 2000);
                            string fwd = string.Format(
                                "{{\"type\":\"client_rtt\",\"team\":{0},\"rtt\":{1}}}",
                                peer.Team,
                                rtt);
                            hostPeer.SendText(fwd);
                        }
                        break;
                    }
                }
            }
        }

        public void RemovePeer(long peerId)
        {
            lock (_sync)
            {
                MpPeer removed;
                if (!_peers.TryGetValue(peerId, out removed)) return;
                _peers.Remove(peerId);

                if (_hostId == peerId)
                {
                    _hostId = -1;
                    _started = false;
                    BroadcastLocked("{\"type\":\"host_closed\",\"message\":\"Хост остановил сервер.\"}", -1);
                    return;
                }

                if (removed.Team >= 0 && removed.Team < _slots.Count)
                {
                    int idx = removed.Team;
                    MpSlot slot = _slots[idx];
                    slot.Name = slot.AiEnabled ? ("ИИ Клан " + (idx + 1)) : ("Пустой слот " + (idx + 1));
                    slot.IsHuman = false;
                    slot.IsHost = false;
                    slot.Connected = false;
                    BroadcastLobbyLocked();
                    string chat = string.Format(
                        "{{\"type\":\"chat\",\"sender\":\"Система\",\"text\":\"{0} покинул лобби ({1}).\"}}",
                        JsonMini.Escape(removed.Name),
                        slot.AiEnabled ? "слот передан ИИ" : "слот освобождён");
                    BroadcastLocked(chat, -1);
                }
            }
        }

        public void CloseAll()
        {
            lock (_sync)
            {
                foreach (KeyValuePair<long, MpPeer> kv in _peers)
                {
                    kv.Value.CloseQuiet();
                }
                _peers.Clear();
                _hostId = -1;
                _started = false;
            }
        }

        private static int Clamp(int value, int min, int max)
        {
            if (value < min) return min;
            if (value > max) return max;
            return value;
        }
    }

    internal sealed class MpServerManager
    {
        private readonly object _lock = new object();
        private TcpListener _listener;
        private Thread _acceptThread;
        private volatile bool _stopFlag;
        private int _port;
        private MpRoom _room;

        public bool IsRunning
        {
            get
            {
                lock (_lock)
                {
                    return _listener != null && !_stopFlag;
                }
            }
        }

        public int StartServer(int port, string distDir)
        {
            StopServer();
            TcpListener listener = new TcpListener(IPAddress.Any, port);
            listener.Start(64);
            int actualPort = ((IPEndPoint)listener.LocalEndpoint).Port;

            MpRoom room = new MpRoom();
            lock (_lock)
            {
                _stopFlag = false;
                _listener = listener;
                _port = actualPort;
                _room = room;
                _acceptThread = new Thread(delegate()
                {
                    AcceptLoop(listener, distDir, room);
                });
                _acceptThread.IsBackground = true;
                _acceptThread.Start();
            }
            return actualPort;
        }

        public void StopServer()
        {
            TcpListener listenerToStop = null;
            MpRoom roomToClose = null;
            Thread threadToJoin = null;

            lock (_lock)
            {
                _stopFlag = true;
                listenerToStop = _listener;
                roomToClose = _room;
                threadToJoin = _acceptThread;
                _listener = null;
                _room = null;
                _acceptThread = null;
                _port = 0;
            }

            if (roomToClose != null) roomToClose.CloseAll();
            if (listenerToStop != null)
            {
                try { listenerToStop.Stop(); } catch { }
            }
            if (threadToJoin != null && threadToJoin.IsAlive)
            {
                try { threadToJoin.Join(500); } catch { }
            }
        }

        public string BuildStatusJson()
        {
            bool running;
            int port;
            lock (_lock)
            {
                running = _listener != null && !_stopFlag;
                port = _port;
            }
            List<string> ips = DetectLanIps();
            StringBuilder sb = new StringBuilder(256);
            sb.Append("{\"ok\":true,\"running\":");
            sb.Append(running ? "true" : "false");
            sb.Append(",\"port\":");
            sb.Append(port);
            sb.Append(",\"ips\":[");
            for (int i = 0; i < ips.Count; i++)
            {
                if (i > 0) sb.Append(',');
                sb.Append('"');
                sb.Append(JsonMini.Escape(ips[i]));
                sb.Append('"');
            }
            sb.Append("],\"wsPath\":\"/ws\"}");
            return sb.ToString();
        }

        private void AcceptLoop(TcpListener listener, string distDir, MpRoom room)
        {
            while (!_stopFlag)
            {
                try
                {
                    if (!listener.Pending())
                    {
                        Thread.Sleep(12);
                        continue;
                    }
                    TcpClient client = listener.AcceptTcpClient();
                    Thread worker = new Thread(delegate()
                    {
                        HandleLanClient(client, distDir, room);
                    });
                    worker.IsBackground = true;
                    worker.Start();
                }
                catch
                {
                    if (_stopFlag) break;
                    Thread.Sleep(25);
                }
            }
        }

        private void HandleLanClient(TcpClient client, string distDir, MpRoom room)
        {
            try
            {
                client.SendBufferSize = 262144;
                client.ReceiveBufferSize = 262144;
                client.NoDelay = true;
                client.ReceiveTimeout = 10000;
                client.SendTimeout = 30000;
                NetworkStream stream = client.GetStream();

                string method;
                string rawTarget;
                Dictionary<string, string> headers;
                if (!HttpHelper.ReadHttpRequest(stream, out method, out rawTarget, out headers))
                {
                    client.Close();
                    return;
                }

                if (method == "OPTIONS")
                {
                    byte[] cors = Encoding.ASCII.GetBytes(
                        "HTTP/1.1 204 No Content\r\nAccess-Control-Allow-Origin: *\r\nAccess-Control-Allow-Methods: GET, POST, OPTIONS\r\nAccess-Control-Allow-Headers: Content-Type\r\nConnection: close\r\n\r\n");
                    stream.Write(cors, 0, cors.Length);
                    stream.Flush();
                    client.Close();
                    return;
                }

                string pathOnly = HttpHelper.PathOnly(rawTarget);
                if (method == "GET" && pathOnly == "/ws")
                {
                    string wsKey;
                    if (headers.TryGetValue("sec-websocket-key", out wsKey) && !string.IsNullOrEmpty(wsKey))
                    {
                        string accept = WsCodec.ComputeAcceptKey(wsKey);
                        string upgradeResp =
                            "HTTP/1.1 101 Switching Protocols\r\n" +
                            "Upgrade: websocket\r\n" +
                            "Connection: Upgrade\r\n" +
                            "Sec-WebSocket-Accept: " + accept + "\r\n\r\n";
                        byte[] respBytes = Encoding.ASCII.GetBytes(upgradeResp);
                        stream.Write(respBytes, 0, respBytes.Length);
                        stream.Flush();

                        client.ReceiveTimeout = 0; // Persistent WS connection
                        MpPeer peer;
                        long peerId = room.AddPeer(client, stream, out peer);
                        try
                        {
                            RunWsReadLoop(stream, peer, peerId, room);
                        }
                        finally
                        {
                            room.RemovePeer(peerId);
                            peer.CloseQuiet();
                        }
                        return;
                    }
                }

                if (pathOnly == "/api/mp/mode")
                {
                    HttpHelper.WriteJsonResponse(stream, "200 OK", "{\"ok\":true,\"mode\":\"local\",\"wsPath\":\"/ws\"}");
                    client.Close();
                    return;
                }
                if (pathOnly == "/api/rooms")
                {
                    HttpHelper.WriteJsonResponse(stream, "200 OK", "{\"ok\":true,\"rooms\":[]}");
                    client.Close();
                    return;
                }
                if (pathOnly == "/api/mp/status")
                {
                    HttpHelper.WriteJsonResponse(stream, "200 OK", BuildStatusJson());
                    client.Close();
                    return;
                }

                HttpHelper.ServeStaticFile(stream, distDir, method, rawTarget, headers);
                client.Close();
            }
            catch
            {
                try { client.Close(); } catch { }
            }
        }

        private void RunWsReadLoop(NetworkStream stream, MpPeer peer, long peerId, MpRoom room)
        {
            MemoryStream fragmented = null;
            while (!_stopFlag && !peer.Closed)
            {
                bool fin;
                byte opcode;
                byte[] payload;
                if (!WsCodec.ReadNextFrame(stream, out fin, out opcode, out payload))
                {
                    break;
                }

                if (opcode == 0x8)
                {
                    peer.SendFrame(0x8, new byte[0]);
                    break;
                }
                if (opcode == 0x9)
                {
                    int pongLen = payload.Length > 125 ? 125 : payload.Length;
                    byte[] pong = new byte[pongLen];
                    if (pongLen > 0) Buffer.BlockCopy(payload, 0, pong, 0, pongLen);
                    peer.SendFrame(0xA, pong);
                    continue;
                }
                if (opcode == 0xA)
                {
                    continue;
                }

                if (opcode == 0x1 || opcode == 0x0)
                {
                    if (opcode == 0x1 && fin && fragmented == null)
                    {
                        string text = Encoding.UTF8.GetString(payload);
                        room.HandleMessage(peerId, text);
                    }
                    else
                    {
                        if (opcode == 0x1)
                        {
                            fragmented = new MemoryStream();
                        }
                        if (fragmented != null)
                        {
                            fragmented.Write(payload, 0, payload.Length);
                            if (fragmented.Length > 16 * 1024 * 1024)
                            {
                                break;
                            }
                            if (fin)
                            {
                                string text = Encoding.UTF8.GetString(fragmented.ToArray());
                                fragmented.Dispose();
                                fragmented = null;
                                room.HandleMessage(peerId, text);
                            }
                        }
                    }
                }
            }
            if (fragmented != null) fragmented.Dispose();
        }

        private static int GetIpPriority(string ip)
        {
            if (string.IsNullOrEmpty(ip) || ip == "127.0.0.1" || ip.StartsWith("127.")) return 4;
            string[] parts = ip.Split('.');
            int a, b, c;
            if (parts.Length == 4 &&
                int.TryParse(parts[0], out a) &&
                int.TryParse(parts[1], out b) &&
                int.TryParse(parts[2], out c))
            {
                if (a == 26) return 0; // Radmin VPN
                if ((a == 100 && b >= 64 && b <= 127) || a == 10) return 1; // Tailscale / ZeroTier / VPN
                if (a == 192 && b == 168 && c != 56 && c != 137) return 2; // LAN (excluding VirtualBox & Windows ICS)
            }
            return 3; // VirtualBox / ICS / WSL / Hyper-V / other
        }

        public static List<string> DetectLanIps()
        {
            List<string> ips = new List<string>();
            try
            {
                NetworkInterface[] nics = NetworkInterface.GetAllNetworkInterfaces();
                for (int i = 0; i < nics.Length; i++)
                {
                    NetworkInterface nic = nics[i];
                    if (nic.OperationalStatus != OperationalStatus.Up) continue;
                    if (nic.NetworkInterfaceType == NetworkInterfaceType.Loopback) continue;

                    IPInterfaceProperties props = nic.GetIPProperties();
                    UnicastIPAddressInformationCollection addrs = props.UnicastAddresses;
                    for (int j = 0; j < addrs.Count; j++)
                    {
                        IPAddress addr = addrs[j].Address;
                        if (addr.AddressFamily != AddressFamily.InterNetwork) continue;
                        string s = addr.ToString();
                        if (s == "0.0.0.0" || s.StartsWith("127.") || s.StartsWith("169.254.")) continue;
                        if (!ips.Contains(s)) ips.Add(s);
                    }
                }
            }
            catch
            {
            }
            if (!ips.Contains("127.0.0.1"))
            {
                ips.Add("127.0.0.1");
            }
            ips.Sort(delegate(string left, string right)
            {
                return GetIpPriority(left).CompareTo(GetIpPriority(right));
            });
            return ips;
        }
    }

    internal static class HttpHelper
    {
        private static readonly Dictionary<string, string> MimeTypes = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
        {
            { ".html", "text/html; charset=utf-8" },
            { ".htm", "text/html; charset=utf-8" },
            { ".js", "application/javascript; charset=utf-8" },
            { ".mjs", "application/javascript; charset=utf-8" },
            { ".css", "text/css; charset=utf-8" },
            { ".glb", "model/gltf-binary" },
            { ".gltf", "model/gltf+json" },
            { ".png", "image/png" },
            { ".jpg", "image/jpeg" },
            { ".jpeg", "image/jpeg" },
            { ".webp", "image/webp" },
            { ".gif", "image/gif" },
            { ".ico", "image/x-icon" },
            { ".webmanifest", "application/manifest+json; charset=utf-8" },
            { ".ttf", "font/ttf" },
            { ".otf", "font/otf" },
            { ".woff", "font/woff" },
            { ".woff2", "font/woff2" },
            { ".svg", "image/svg+xml" },
            { ".json", "application/json; charset=utf-8" },
            { ".wav", "audio/wav" },
            { ".mp3", "audio/mpeg" },
            { ".ogg", "audio/ogg" },
            { ".wasm", "application/wasm" },
            { ".txt", "text/plain; charset=utf-8" }
        };

        public static bool ReadHttpRequest(
            NetworkStream stream,
            out string method,
            out string rawTarget,
            out Dictionary<string, string> headers)
        {
            method = "";
            rawTarget = "/";
            headers = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);

            List<byte> buf = new List<byte>(512);
            int matched = 0;
            while (buf.Count < 16384)
            {
                int b = stream.ReadByte();
                if (b < 0) break;
                buf.Add((byte)b);
                int c = buf.Count;
                if (c >= 4 &&
                    buf[c - 4] == '\r' && buf[c - 3] == '\n' &&
                    buf[c - 2] == '\r' && buf[c - 1] == '\n')
                {
                    matched = 4;
                    break;
                }
                if (c >= 2 && buf[c - 2] == '\n' && buf[c - 1] == '\n')
                {
                    matched = 2;
                    break;
                }
            }

            if (buf.Count == 0 || matched == 0) return false;
            string headText = Encoding.ASCII.GetString(buf.ToArray());
            string[] lines = headText.Split(new[] { "\r\n", "\n" }, StringSplitOptions.RemoveEmptyEntries);
            if (lines.Length == 0) return false;

            string[] parts = lines[0].Split(new[] { ' ' }, StringSplitOptions.RemoveEmptyEntries);
            if (parts.Length < 2) return false;
            method = parts[0].ToUpperInvariant();
            rawTarget = parts[1];

            for (int i = 1; i < lines.Length; i++)
            {
                int colon = lines[i].IndexOf(':');
                if (colon > 0)
                {
                    string k = lines[i].Substring(0, colon).Trim();
                    string v = lines[i].Substring(colon + 1).Trim();
                    headers[k] = v;
                }
            }

            string clStr;
            int contentLen;
            if (headers.TryGetValue("content-length", out clStr) &&
                int.TryParse(clStr, out contentLen) &&
                contentLen > 0 && contentLen <= 65536)
            {
                byte[] drain = new byte[contentLen];
                int read = 0;
                while (read < contentLen)
                {
                    int n = stream.Read(drain, read, contentLen - read);
                    if (n <= 0) break;
                    read += n;
                }
            }

            return true;
        }

        public static string PathOnly(string rawTarget)
        {
            if (string.IsNullOrEmpty(rawTarget)) return "/";
            int q = rawTarget.IndexOf('?');
            string p = q >= 0 ? rawTarget.Substring(0, q) : rawTarget;
            int h = p.IndexOf('#');
            return h >= 0 ? p.Substring(0, h) : p;
        }

        public static int ParseQueryPort(string rawTarget, int fallback)
        {
            int q = rawTarget.IndexOf('?');
            if (q < 0) return fallback;
            string query = rawTarget.Substring(q + 1);
            string[] pairs = query.Split('&');
            for (int i = 0; i < pairs.Length; i++)
            {
                int eq = pairs[i].IndexOf('=');
                if (eq > 0 && pairs[i].Substring(0, eq) == "port")
                {
                    int p;
                    if (int.TryParse(pairs[i].Substring(eq + 1), out p) && p >= 1024 && p <= 65535)
                    {
                        return p;
                    }
                }
            }
            return fallback;
        }

        public static void WriteJsonResponse(NetworkStream stream, string status, string body)
        {
            byte[] bodyBytes = Encoding.UTF8.GetBytes(body);
            string hdr = string.Format(
                "HTTP/1.1 {0}\r\nContent-Type: application/json; charset=utf-8\r\nAccess-Control-Allow-Origin: *\r\nContent-Length: {1}\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n",
                status,
                bodyBytes.Length);
            byte[] hdrBytes = Encoding.ASCII.GetBytes(hdr);
            stream.Write(hdrBytes, 0, hdrBytes.Length);
            stream.Write(bodyBytes, 0, bodyBytes.Length);
            stream.Flush();
        }

        public static void ServeStaticFile(NetworkStream stream, string rootDir, string method, string rawTarget)
        {
            ServeStaticFile(stream, rootDir, method, rawTarget, null);
        }

        public static void ServeStaticFile(
            NetworkStream stream,
            string rootDir,
            string method,
            string rawTarget,
            Dictionary<string, string> headers)
        {
            if (method != "GET" && method != "HEAD")
            {
                byte[] mna = Encoding.ASCII.GetBytes("HTTP/1.1 405 Method Not Allowed\r\nContent-Length: 0\r\nConnection: close\r\n\r\n");
                stream.Write(mna, 0, mna.Length);
                return;
            }

            string filePath = ResolveSafePath(rootDir, rawTarget);
            if (filePath == null)
            {
                byte[] nf = Encoding.UTF8.GetBytes("404 Not Found");
                string hdr404 = string.Format(
                    "HTTP/1.1 404 Not Found\r\nContent-Type: text/plain; charset=utf-8\r\nContent-Length: {0}\r\nConnection: close\r\n\r\n",
                    nf.Length);
                byte[] hBytes = Encoding.ASCII.GetBytes(hdr404);
                stream.Write(hBytes, 0, hBytes.Length);
                if (method == "GET") stream.Write(nf, 0, nf.Length);
                stream.Flush();
                return;
            }

            FileInfo fi = new FileInfo(filePath);
            string ext = fi.Extension;
            string mime;
            if (!MimeTypes.TryGetValue(ext, out mime)) mime = "application/octet-stream";

            string pathOnly = PathOnly(rawTarget);
            bool isHtml = ext.Equals(".html", StringComparison.OrdinalIgnoreCase) || ext.Equals(".htm", StringComparison.OrdinalIgnoreCase);
            bool isAsset = pathOnly.StartsWith("/assets/", StringComparison.OrdinalIgnoreCase);
            string cacheCtrl = isHtml
                ? "no-cache"
                : isAsset
                    ? "public, max-age=31536000, immutable"
                    : "public, max-age=3600";

            bool isCompressible =
                ext.Equals(".html", StringComparison.OrdinalIgnoreCase) ||
                ext.Equals(".htm", StringComparison.OrdinalIgnoreCase) ||
                ext.Equals(".js", StringComparison.OrdinalIgnoreCase) ||
                ext.Equals(".mjs", StringComparison.OrdinalIgnoreCase) ||
                ext.Equals(".css", StringComparison.OrdinalIgnoreCase) ||
                ext.Equals(".glb", StringComparison.OrdinalIgnoreCase) ||
                ext.Equals(".json", StringComparison.OrdinalIgnoreCase) ||
                ext.Equals(".svg", StringComparison.OrdinalIgnoreCase);

            string acceptEnc = "";
            if (headers != null) headers.TryGetValue("accept-encoding", out acceptEnc);
            bool useGzip =
                method == "GET" &&
                isCompressible &&
                fi.Length > 0 &&
                !string.IsNullOrEmpty(acceptEnc) &&
                acceptEnc.IndexOf("gzip", StringComparison.OrdinalIgnoreCase) >= 0;

            if (useGzip)
            {
                using (MemoryStream compressed = new MemoryStream())
                {
                    using (FileStream fs = new FileStream(filePath, FileMode.Open, FileAccess.Read, FileShare.ReadWrite))
                    using (GZipStream gz = new GZipStream(compressed, CompressionMode.Compress, true))
                    {
                        byte[] buffer = new byte[65536];
                        int read;
                        while ((read = fs.Read(buffer, 0, buffer.Length)) > 0)
                        {
                            gz.Write(buffer, 0, read);
                        }
                    }

                    long gzLen = compressed.Length;
                    string hdrGz = string.Format(
                        "HTTP/1.1 200 OK\r\nContent-Type: {0}\r\nContent-Encoding: gzip\r\nVary: Accept-Encoding\r\nContent-Length: {1}\r\nCache-Control: {2}\r\nX-Content-Type-Options: nosniff\r\nConnection: close\r\n\r\n",
                        mime,
                        gzLen,
                        cacheCtrl);
                    byte[] hdrGzBytes = Encoding.ASCII.GetBytes(hdrGz);
                    stream.Write(hdrGzBytes, 0, hdrGzBytes.Length);
                    stream.Write(compressed.GetBuffer(), 0, (int)gzLen);
                }
                stream.Flush();
                return;
            }

            string varyHdr = isCompressible ? "Vary: Accept-Encoding\r\n" : "";
            string hdr200 = string.Format(
                "HTTP/1.1 200 OK\r\nContent-Type: {0}\r\n{1}Content-Length: {2}\r\nCache-Control: {3}\r\nX-Content-Type-Options: nosniff\r\nConnection: close\r\n\r\n",
                mime,
                varyHdr,
                fi.Length,
                cacheCtrl);
            byte[] hdr200Bytes = Encoding.ASCII.GetBytes(hdr200);
            stream.Write(hdr200Bytes, 0, hdr200Bytes.Length);

            if (method == "GET")
            {
                using (FileStream fs = new FileStream(filePath, FileMode.Open, FileAccess.Read, FileShare.ReadWrite))
                {
                    byte[] buffer = new byte[65536];
                    int read;
                    while ((read = fs.Read(buffer, 0, buffer.Length)) > 0)
                    {
                        stream.Write(buffer, 0, read);
                    }
                }
            }
            stream.Flush();
        }

        private static string ResolveSafePath(string rootDir, string rawTarget)
        {
            string p = PathOnly(rawTarget);
            try { p = Uri.UnescapeDataString(p); } catch { }
            p = p.TrimStart('/');

            string fullRoot = Path.GetFullPath(rootDir);
            if (!fullRoot.EndsWith(Path.DirectorySeparatorChar.ToString()))
            {
                fullRoot += Path.DirectorySeparatorChar;
            }

            if (string.IsNullOrEmpty(p))
            {
                p = "index.html";
            }

            p = p.Replace('/', Path.DirectorySeparatorChar);
            if (p.IndexOf("..", StringComparison.Ordinal) >= 0 || p.IndexOf(':') >= 0)
            {
                return null;
            }

            string candidate = Path.GetFullPath(Path.Combine(fullRoot, p));
            if (!candidate.StartsWith(fullRoot, StringComparison.OrdinalIgnoreCase))
            {
                return null;
            }

            if (Directory.Exists(candidate))
            {
                candidate = Path.Combine(candidate, "index.html");
            }

            return File.Exists(candidate) ? candidate : null;
        }
    }

    internal sealed class LauncherContext : ApplicationContext
    {
        private readonly string _distDir;
        private readonly int _port;
        private readonly MpServerManager _mpManager = new MpServerManager();
        private readonly TcpListener _localListener;
        private readonly Thread _localThread;
        private readonly string _portFile;
        private readonly string _profileDir;
        private readonly NotifyIcon _trayIcon;
        private readonly System.Windows.Forms.Timer _watchTimer;
        private volatile bool _stopFlag;
        private Process _browserProc;
        private DateTime _browserStartUtc;
        private bool _browserObservedAlive;
        private string _browserProcessName;
        private readonly HashSet<int> _boostedPids = new HashSet<int>();

        public LauncherContext(string distDir, TcpListener localListener, int port, string portFile, string profileDir)
        {
            _distDir = distDir;
            _localListener = localListener;
            _port = port;
            _portFile = portFile;
            _profileDir = profileDir;

            NativePerf.EnableRuntimePerf();

            _localThread = new Thread(LocalAcceptLoop);
            _localThread.IsBackground = true;
            _localThread.Start();

            Icon icon = LoadTrayIcon();
            ContextMenuStrip menu = new ContextMenuStrip();
            ToolStripMenuItem openItem = new ToolStripMenuItem("Открыть игру");
            openItem.Click += delegate { OpenBrowserWindow(); };
            ToolStripMenuItem fwItem = new ToolStripMenuItem("Открыть порт 7777 в Брандмауэре (Radmin VPN)");
            fwItem.Click += delegate { OpenFirewallPort7777(); };
            ToolStripMenuItem exitItem = new ToolStripMenuItem("Выход");
            exitItem.Click += delegate { ShutdownAndExit(); };
            menu.Items.Add(openItem);
            menu.Items.Add(fwItem);
            menu.Items.Add(new ToolStripSeparator());
            menu.Items.Add(exitItem);

            _trayIcon = new NotifyIcon();
            _trayIcon.Icon = icon;
            _trayIcon.Text = "ŌKAMI: Эпоха Сёгуната";
            _trayIcon.ContextMenuStrip = menu;
            _trayIcon.DoubleClick += delegate { OpenBrowserWindow(); };
            _trayIcon.Visible = true;

            _watchTimer = new System.Windows.Forms.Timer();
            _watchTimer.Interval = 1000;
            _watchTimer.Tick += OnWatchTick;
            _watchTimer.Start();

            OpenBrowserWindow();
        }

        private void OpenFirewallPort7777()
        {
            try
            {
                ProcessStartInfo psi = new ProcessStartInfo();
                psi.FileName = "netsh";
                psi.Arguments = "advfirewall firewall add rule name=\"OKAMI Multiplayer TCP 7777\" dir=in action=allow protocol=TCP localport=7777 profile=any";
                psi.Verb = "runas";
                psi.UseShellExecute = true;
                psi.WindowStyle = ProcessWindowStyle.Hidden;

                using (Process proc = Process.Start(psi))
                {
                    if (proc != null)
                    {
                        proc.WaitForExit();
                        if (proc.ExitCode == 0)
                        {
                            MessageBox.Show(
                                "Порт TCP 7777 успешно открыт в Брандмауэре Windows для всех сетей (включая Radmin VPN)!",
                                "OKAMI: Эпоха Сёгуната",
                                MessageBoxButtons.OK,
                                MessageBoxIcon.Information);
                        }
                        else
                        {
                            MessageBox.Show(
                                "Команда netsh завершилась с кодом " + proc.ExitCode + ". Попробуйте запустить лаунчер от имени администратора.",
                                "OKAMI: Эпоха Сёгуната",
                                MessageBoxButtons.OK,
                                MessageBoxIcon.Warning);
                        }
                    }
                }
            }
            catch (System.ComponentModel.Win32Exception)
            {
                MessageBox.Show(
                    "Операция отменена пользователем (требуются права администратора для изменения Брандмауэра Windows).",
                    "OKAMI: Эпоха Сёгуната",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Warning);
            }
            catch (Exception ex)
            {
                MessageBox.Show(
                    "Не удалось добавить правило брандмауэра: " + ex.Message,
                    "OKAMI: Эпоха Сёгуната",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Error);
            }
        }

        private Icon LoadTrayIcon()
        {
            try
            {
                string exeDir = Path.GetDirectoryName(Application.ExecutablePath);
                if (!string.IsNullOrEmpty(exeDir))
                {
                    string ico = Path.Combine(exeDir, "okami.ico");
                    if (File.Exists(ico)) return new Icon(ico);
                }
                return Icon.ExtractAssociatedIcon(Application.ExecutablePath);
            }
            catch
            {
                return SystemIcons.Application;
            }
        }

        public static string BuildBrowserArgs(string url, string profileDir)
        {
            return string.Format(
                "--app={0} --start-fullscreen --new-window \"--user-data-dir={1}\" --no-first-run --no-default-browser-check --ignore-gpu-blocklist --enable-gpu-rasterization --enable-zero-copy --enable-webgl --use-angle=d3d11 --force-high-performance-gpu --enable-accelerated-2d-canvas --disable-background-timer-throttling --disable-renderer-backgrounding --disable-backgrounding-occluded-windows --disable-features=msEdgeSidebarV2,CalculateNativeWinOcclusion,UseEcoQoSForBackgroundProcess",
                url,
                profileDir);
        }

        public static ProcessStartInfo BuildBrowserStartInfo(string browserPath, string url, string profileDir)
        {
            ProcessStartInfo psi = new ProcessStartInfo(browserPath, BuildBrowserArgs(url, profileDir));
            psi.UseShellExecute = false;
            psi.EnvironmentVariables["SHIM_MCCOMPAT"] = "0x800000001";
            psi.EnvironmentVariables["DISABLE_LAYER_AMD_SWITCHABLE_GRAPHICS_1"] = "1";
            psi.EnvironmentVariables["GPU_MAX_ALLOC_PERCENT"] = "100";
            psi.EnvironmentVariables["GPU_USE_SYNC_OBJECTS"] = "1";
            return psi;
        }

        public void OpenBrowserWindow()
        {
            string url = string.Format("http://127.0.0.1:{0}/", _port);
            string browser = FindChromiumBrowser();
            try
            {
                if (browser != null)
                {
                    ProcessStartInfo psi = BuildBrowserStartInfo(browser, url, _profileDir);
                    _browserProc = Process.Start(psi);
                    _browserStartUtc = DateTime.UtcNow;
                    _browserProcessName = Path.GetFileNameWithoutExtension(browser);
                    _browserObservedAlive = _browserProc != null;
                    if (_browserProc != null)
                    {
                        NativePerf.BoostProcessPerf(_browserProc);
                        _boostedPids.Add(_browserProc.Id);
                    }
                }
                else
                {
                    Process.Start(new ProcessStartInfo(url) { UseShellExecute = true });
                    _browserProc = null;
                    _browserProcessName = null;
                    _browserObservedAlive = false;
                }
            }
            catch
            {
                try { Process.Start(new ProcessStartInfo(url) { UseShellExecute = true }); } catch { }
            }
        }

        private void BoostBrowserChildProcesses()
        {
            if (string.IsNullOrEmpty(_browserProcessName)) return;
            DateTime cutoff = _browserStartUtc.AddSeconds(-1);
            try
            {
                Process[] procs = Process.GetProcessesByName(_browserProcessName);
                for (int i = 0; i < procs.Length; i++)
                {
                    Process p = procs[i];
                    try
                    {
                        if (_boostedPids.Contains(p.Id)) continue;
                        DateTime startedUtc = p.StartTime.ToUniversalTime();
                        if (startedUtc >= cutoff)
                        {
                            NativePerf.BoostProcessPerf(p);
                            _boostedPids.Add(p.Id);
                        }
                    }
                    catch { }
                    finally
                    {
                        try { p.Dispose(); } catch { }
                    }
                }
            }
            catch { }
        }

        private void OnWatchTick(object sender, EventArgs e)
        {
            if (_browserObservedAlive && _browserProc != null)
            {
                try
                {
                    if ((DateTime.UtcNow - _browserStartUtc).TotalSeconds >= 1.5)
                    {
                        BoostBrowserChildProcesses();
                    }

                    if (_browserProc.HasExited)
                    {
                        TimeSpan lived = DateTime.UtcNow - _browserStartUtc;
                        _browserObservedAlive = false;
                        if (lived.TotalSeconds >= 3.0 && !_mpManager.IsRunning)
                        {
                            ShutdownAndExit();
                        }
                    }
                }
                catch
                {
                    _browserObservedAlive = false;
                }
            }
        }

        private void LocalAcceptLoop()
        {
            while (!_stopFlag)
            {
                try
                {
                    if (!_localListener.Pending())
                    {
                        Thread.Sleep(12);
                        continue;
                    }
                    TcpClient client = _localListener.AcceptTcpClient();
                    Thread worker = new Thread(delegate()
                    {
                        HandleLocalClient(client);
                    });
                    worker.IsBackground = true;
                    worker.Start();
                }
                catch
                {
                    if (_stopFlag) break;
                    Thread.Sleep(25);
                }
            }
        }

        private void HandleLocalClient(TcpClient client)
        {
            try
            {
                client.NoDelay = true;
                client.ReceiveTimeout = 5000;
                client.SendTimeout = 30000;
                NetworkStream stream = client.GetStream();

                string method;
                string rawTarget;
                Dictionary<string, string> headers;
                if (!HttpHelper.ReadHttpRequest(stream, out method, out rawTarget, out headers))
                {
                    client.Close();
                    return;
                }

                if (method == "OPTIONS")
                {
                    byte[] cors = Encoding.ASCII.GetBytes(
                        "HTTP/1.1 204 No Content\r\nAccess-Control-Allow-Origin: *\r\nAccess-Control-Allow-Methods: GET, POST, OPTIONS\r\nAccess-Control-Allow-Headers: Content-Type\r\nConnection: close\r\n\r\n");
                    stream.Write(cors, 0, cors.Length);
                    stream.Flush();
                    client.Close();
                    return;
                }

                string pathOnly = HttpHelper.PathOnly(rawTarget);
                if (pathOnly == "/api/mp/mode")
                {
                    HttpHelper.WriteJsonResponse(stream, "200 OK", "{\"ok\":true,\"mode\":\"local\",\"wsPath\":\"/ws\"}");
                    client.Close();
                    return;
                }
                if (pathOnly == "/api/rooms")
                {
                    HttpHelper.WriteJsonResponse(stream, "200 OK", "{\"ok\":true,\"rooms\":[]}");
                    client.Close();
                    return;
                }
                if (pathOnly == "/api/mp/status")
                {
                    HttpHelper.WriteJsonResponse(stream, "200 OK", _mpManager.BuildStatusJson());
                    client.Close();
                    return;
                }
                if (pathOnly == "/api/mp/host" && (method == "POST" || method == "GET"))
                {
                    int mpPort = HttpHelper.ParseQueryPort(rawTarget, 7777);
                    try
                    {
                        _mpManager.StartServer(mpPort, _distDir);
                        HttpHelper.WriteJsonResponse(stream, "200 OK", _mpManager.BuildStatusJson());
                    }
                    catch (Exception ex)
                    {
                        string errJson = "{\"ok\":false,\"error\":\"" + JsonMini.Escape(ex.Message) + "\"}";
                        HttpHelper.WriteJsonResponse(stream, "200 OK", errJson);
                    }
                    client.Close();
                    return;
                }
                if (pathOnly == "/api/mp/stop" && (method == "POST" || method == "GET"))
                {
                    _mpManager.StopServer();
                    HttpHelper.WriteJsonResponse(stream, "200 OK", _mpManager.BuildStatusJson());
                    client.Close();
                    return;
                }

                HttpHelper.ServeStaticFile(stream, _distDir, method, rawTarget, headers);
                client.Close();
            }
            catch
            {
                try { client.Close(); } catch { }
            }
        }

        private void ShutdownAndExit()
        {
            _stopFlag = true;
            _watchTimer.Stop();
            _mpManager.StopServer();
            try { _localListener.Stop(); } catch { }
            try
            {
                if (File.Exists(_portFile)) File.Delete(_portFile);
            }
            catch { }
            if (_trayIcon != null)
            {
                _trayIcon.Visible = false;
                _trayIcon.Dispose();
            }
            NativePerf.DisableRuntimePerf();
            ExitThread();
        }

        public static string FindChromiumBrowser()
        {
            string localApp = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
            string progFiles = Environment.GetEnvironmentVariable("ProgramFiles") ?? @"C:\Program Files";
            string progX86 = Environment.GetEnvironmentVariable("ProgramFiles(x86)") ?? @"C:\Program Files (x86)";

            string[] candidates =
            {
                Path.Combine(progX86, @"Microsoft\Edge\Application\msedge.exe"),
                Path.Combine(progFiles, @"Microsoft\Edge\Application\msedge.exe"),
                Path.Combine(localApp, @"Microsoft\Edge\Application\msedge.exe"),
                Path.Combine(progFiles, @"Google\Chrome\Application\chrome.exe"),
                Path.Combine(progX86, @"Google\Chrome\Application\chrome.exe"),
                Path.Combine(localApp, @"Google\Chrome\Application\chrome.exe"),
                Path.Combine(progFiles, @"BraveSoftware\Brave-Browser\Application\brave.exe"),
                Path.Combine(localApp, @"BraveSoftware\Brave-Browser\Application\brave.exe"),
                Path.Combine(localApp, @"Yandex\YandexBrowser\Application\browser.exe"),
                Path.Combine(progX86, @"Yandex\YandexBrowser\Application\browser.exe"),
                Path.Combine(progFiles, @"Yandex\YandexBrowser\Application\browser.exe"),
                Path.Combine(localApp, @"Programs\Opera GX\launcher.exe"),
                Path.Combine(localApp, @"Programs\Opera GX\opera.exe"),
                Path.Combine(progFiles, @"Opera GX\launcher.exe"),
                Path.Combine(progX86, @"Opera GX\launcher.exe"),
                Path.Combine(localApp, @"Programs\Opera\launcher.exe"),
                Path.Combine(localApp, @"Programs\Opera\opera.exe"),
                Path.Combine(progFiles, @"Opera\launcher.exe"),
                Path.Combine(progX86, @"Opera\launcher.exe"),
                Path.Combine(localApp, @"Vivaldi\Application\vivaldi.exe"),
                Path.Combine(progFiles, @"Vivaldi\Application\vivaldi.exe"),
                Path.Combine(progX86, @"Vivaldi\Application\vivaldi.exe")
            };

            for (int i = 0; i < candidates.Length; i++)
            {
                if (File.Exists(candidates[i])) return candidates[i];
            }
            return null;
        }
    }

    internal static class Program
    {
        private static void WriteErrorLog(Exception ex)
        {
            try
            {
                string logPath = Path.Combine(Path.GetTempPath(), "Okami_Launcher_Error.log");
                string entry = string.Format(
                    "[{0:yyyy-MM-dd HH:mm:ss}] {1}{2}{2}",
                    DateTime.Now,
                    ex != null ? ex.ToString() : "Unknown error",
                    Environment.NewLine);
                File.AppendAllText(logPath, entry, Encoding.UTF8);
            }
            catch { }
        }

        private static void ReportFatal(Exception ex)
        {
            WriteErrorLog(ex);
            try
            {
                string msg = ex != null ? ex.Message : "Неизвестная ошибка";
                string logPath = Path.Combine(Path.GetTempPath(), "Okami_Launcher_Error.log");
                MessageBox.Show(
                    "Ошибка запуска OKAMI: Эпоха Сёгуната:\n\n" + msg + "\n\nПодробности записаны в:\n" + logPath,
                    "OKAMI: Эпоха Сёгуната",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Error);
            }
            catch { }
        }

        private static string FindDistDir()
        {
            string exeDir = Path.GetDirectoryName(Application.ExecutablePath);
            if (!string.IsNullOrEmpty(exeDir))
            {
                string direct = Path.Combine(exeDir, "dist");
                if (File.Exists(Path.Combine(direct, "index.html"))) return direct;

                string repoRel = Path.GetFullPath(Path.Combine(exeDir, @"..\..\game\dist"));
                if (File.Exists(Path.Combine(repoRel, "index.html"))) return repoRel;
            }

            string cwd = Directory.GetCurrentDirectory();
            string c1 = Path.Combine(cwd, "dist");
            if (File.Exists(Path.Combine(c1, "index.html"))) return c1;
            string c2 = Path.Combine(cwd, @"game\dist");
            if (File.Exists(Path.Combine(c2, "index.html"))) return c2;

            return null;
        }

        private static bool CheckExistingServer(int port)
        {
            try
            {
                using (TcpClient c = new TcpClient())
                {
                    IAsyncResult ar = c.BeginConnect(IPAddress.Loopback, port, null, null);
                    if (!ar.AsyncWaitHandle.WaitOne(200)) return false;
                    c.EndConnect(ar);
                    c.ReceiveTimeout = 300;
                    c.SendTimeout = 300;
                    NetworkStream s = c.GetStream();
                    byte[] req = Encoding.ASCII.GetBytes(string.Format("HEAD / HTTP/1.1\r\nHost: 127.0.0.1:{0}\r\nConnection: close\r\n\r\n", port));
                    s.Write(req, 0, req.Length);
                    byte[] buf = new byte[64];
                    int n = s.Read(buf, 0, buf.Length);
                    if (n > 0)
                    {
                        string resp = Encoding.ASCII.GetString(buf, 0, n);
                        return resp.Contains("200 OK");
                    }
                }
            }
            catch { }
            return false;
        }

        private static TcpListener BindLocalServer(out int port)
        {
            for (int p = 4173; p <= 4199; p++)
            {
                try
                {
                    TcpListener l = new TcpListener(IPAddress.Loopback, p);
                    l.Start(64);
                    port = p;
                    return l;
                }
                catch { }
            }
            try
            {
                TcpListener l = new TcpListener(IPAddress.Loopback, 0);
                l.Start(64);
                port = ((IPEndPoint)l.LocalEndpoint).Port;
                return l;
            }
            catch
            {
                port = 0;
                return null;
            }
        }

        [STAThread]
        public static void Main(string[] args)
        {
            Application.SetUnhandledExceptionMode(UnhandledExceptionMode.CatchException);
            Application.ThreadException += delegate(object sender, ThreadExceptionEventArgs e)
            {
                ReportFatal(e.Exception);
            };
            AppDomain.CurrentDomain.UnhandledException += delegate(object sender, UnhandledExceptionEventArgs e)
            {
                ReportFatal(e.ExceptionObject as Exception);
            };

            try
            {
                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);

                string distDir = FindDistDir();
                if (distDir == null)
                {
                    MessageBox.Show(
                        "Не найдена папка с файлами игры (dist\\index.html).\nПереустановите игру через Okami_AgeOfShoguns_Setup.exe.",
                        "OKAMI: Эпоха Сёгуната",
                        MessageBoxButtons.OK,
                        MessageBoxIcon.Error);
                    Environment.Exit(1);
                    return;
                }

                string appDataDir = Path.Combine(
                    Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                    "Okami_AgeOfShoguns");
                Directory.CreateDirectory(appDataDir);
                string portFile = Path.Combine(appDataDir, "running_port.txt");
                string profileDir = Path.Combine(appDataDir, "browser_profile");
                Directory.CreateDirectory(profileDir);

                if (File.Exists(portFile))
                {
                    try
                    {
                        int existingPort;
                        if (int.TryParse(File.ReadAllText(portFile).Trim(), out existingPort) && CheckExistingServer(existingPort))
                        {
                            string url = string.Format("http://127.0.0.1:{0}/", existingPort);
                            string browser = LauncherContext.FindChromiumBrowser();
                            if (browser != null)
                            {
                                NativePerf.EnsureOwnHighPerfGpuPreference();
                                ProcessStartInfo psi = LauncherContext.BuildBrowserStartInfo(browser, url, profileDir);
                                Process p = Process.Start(psi);
                                if (p != null)
                                {
                                    NativePerf.BoostProcessPerf(p);
                                }
                            }
                            else
                            {
                                Process.Start(new ProcessStartInfo(url) { UseShellExecute = true });
                            }
                            return;
                        }
                    }
                    catch { }
                }

                int port;
                TcpListener listener = BindLocalServer(out port);
                if (listener == null)
                {
                    MessageBox.Show(
                        "Не удалось открыть локальный порт (4173–4199) для запуска игры.",
                        "OKAMI: Эпоха Сёгуната",
                        MessageBoxButtons.OK,
                        MessageBoxIcon.Error);
                    Environment.Exit(2);
                    return;
                }

                try { File.WriteAllText(portFile, port.ToString()); } catch { }

                LauncherContext ctx = new LauncherContext(distDir, listener, port, portFile, profileDir);
                Application.Run(ctx);
            }
            catch (Exception ex)
            {
                ReportFatal(ex);
                Environment.Exit(1);
            }
        }
    }
}
