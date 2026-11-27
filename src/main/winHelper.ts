import { ChildProcessWithoutNullStreams, spawn } from 'node:child_process';
import { EventEmitter } from 'node:events';
import readline from 'node:readline';

const PS_HELPER_SCRIPT = `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms

$csharp = @"
using System;
using System.Runtime.InteropServices;
using System.Text;
using System.Diagnostics;

public static class SaywiseWin32 {
    [DllImport("user32.dll")]
    public static extern IntPtr GetForegroundWindow();

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    public static extern int GetWindowText(IntPtr hWnd, StringBuilder text, int count);

    [DllImport("user32.dll")]
    public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint processId);

    [DllImport("user32.dll")]
    public static extern short GetAsyncKeyState(int vKey);

    [DllImport("user32.dll", SetLastError = true)]
    public static extern uint SendInput(uint nInputs, INPUT[] pInputs, int cbSize);

    [StructLayout(LayoutKind.Sequential)]
    public struct INPUT {
        public uint type;
        public InputUnion u;
    }

    [StructLayout(LayoutKind.Explicit)]
    public struct InputUnion {
        [FieldOffset(0)] public MOUSEINPUT mi;
        [FieldOffset(0)] public KEYBDINPUT ki;
    }

    [StructLayout(LayoutKind.Sequential)]
    public struct MOUSEINPUT {
        public int dx;
        public int dy;
        public uint mouseData;
        public uint dwFlags;
        public uint time;
        public IntPtr dwExtraInfo;
    }

    [StructLayout(LayoutKind.Sequential)]
    public struct KEYBDINPUT {
        public ushort wVk;
        public ushort wScan;
        public uint dwFlags;
        public uint time;
        public IntPtr dwExtraInfo;
    }

    private const uint INPUT_KEYBOARD = 1;
    private const uint KEYEVENTF_KEYUP = 0x0002;
    private const uint KEYEVENTF_UNICODE = 0x0004;
    private const ushort VK_CONTROL = 0x11;
    private const ushort VK_C = 0x43;
    private const ushort VK_V = 0x56;

    [DllImport("advapi32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
    private static extern bool CredWriteW(ref CREDENTIAL userCredential, uint flags);

    [DllImport("advapi32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
    private static extern bool CredReadW(string target, uint type, uint reservedFlag, out IntPtr credentialPtr);

    [DllImport("advapi32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
    private static extern bool CredDeleteW(string target, uint type, uint flags);

    [DllImport("advapi32.dll", SetLastError = true)]
    private static extern void CredFree(IntPtr buffer);

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    private struct CREDENTIAL {
        public uint Flags;
        public uint Type;
        public string TargetName;
        public string Comment;
        public System.Runtime.InteropServices.ComTypes.FILETIME LastWritten;
        public uint CredentialBlobSize;
        public IntPtr CredentialBlob;
        public uint Persist;
        public uint AttributeCount;
        public IntPtr Attributes;
        public string TargetAlias;
        public string UserName;
    }

    private const uint CRED_TYPE_GENERIC = 1;
    private const uint CRED_PERSIST_LOCAL_MACHINE = 2;

    public static bool WriteCredential(string targetName, string secret) {
        byte[] bytes = Encoding.Unicode.GetBytes(secret ?? "");
        IntPtr blob = Marshal.AllocCoTaskMem(bytes.Length > 0 ? bytes.Length : 2);
        try {
            if (bytes.Length > 0) Marshal.Copy(bytes, 0, blob, bytes.Length);
            CREDENTIAL cred = new CREDENTIAL {
                Type = CRED_TYPE_GENERIC,
                TargetName = targetName,
                CredentialBlobSize = (uint)bytes.Length,
                CredentialBlob = blob,
                Persist = CRED_PERSIST_LOCAL_MACHINE,
                UserName = Environment.UserName
            };
            return CredWriteW(ref cred, 0);
        } finally {
            Marshal.FreeCoTaskMem(blob);
        }
    }

    public static string ReadCredential(string targetName) {
        IntPtr credPtr;
        if (!CredReadW(targetName, CRED_TYPE_GENERIC, 0, out credPtr)) {
            return "";
        }
        try {
            CREDENTIAL cred = (CREDENTIAL)Marshal.PtrToStructure(credPtr, typeof(CREDENTIAL));
            if (cred.CredentialBlobSize == 0 || cred.CredentialBlob == IntPtr.Zero) return "";
            byte[] bytes = new byte[cred.CredentialBlobSize];
            Marshal.Copy(cred.CredentialBlob, bytes, 0, (int)cred.CredentialBlobSize);
            return Encoding.Unicode.GetString(bytes);
        } finally {
            CredFree(credPtr);
        }
    }

    public static bool DeleteCredential(string targetName) {
        return CredDeleteW(targetName, CRED_TYPE_GENERIC, 0);
    }

    public static void SendUnicodeText(string text) {
        if (string.IsNullOrEmpty(text)) return;
        foreach (char ch in text) {
            if (ch == '\\r') continue;
            if (ch == '\\n') {
                INPUT[] enter = new INPUT[2];
                enter[0].type = INPUT_KEYBOARD;
                enter[0].u.ki.wVk = 0x0D;
                enter[1].type = INPUT_KEYBOARD;
                enter[1].u.ki.wVk = 0x0D;
                enter[1].u.ki.dwFlags = KEYEVENTF_KEYUP;
                SendInput(2, enter, Marshal.SizeOf(typeof(INPUT)));
                continue;
            }
            INPUT[] inputs = new INPUT[2];
            inputs[0].type = INPUT_KEYBOARD;
            inputs[0].u.ki.wScan = ch;
            inputs[0].u.ki.dwFlags = KEYEVENTF_UNICODE;
            inputs[1].type = INPUT_KEYBOARD;
            inputs[1].u.ki.wScan = ch;
            inputs[1].u.ki.dwFlags = KEYEVENTF_UNICODE | KEYEVENTF_KEYUP;
            SendInput(2, inputs, Marshal.SizeOf(typeof(INPUT)));
        }
    }

    public static void SendCtrlCombo(ushort key) {
        INPUT[] inputs = new INPUT[4];
        inputs[0].type = INPUT_KEYBOARD;
        inputs[0].u.ki.wVk = VK_CONTROL;

        inputs[1].type = INPUT_KEYBOARD;
        inputs[1].u.ki.wVk = key;

        inputs[2].type = INPUT_KEYBOARD;
        inputs[2].u.ki.wVk = key;
        inputs[2].u.ki.dwFlags = KEYEVENTF_KEYUP;

        inputs[3].type = INPUT_KEYBOARD;
        inputs[3].u.ki.wVk = VK_CONTROL;
        inputs[3].u.ki.dwFlags = KEYEVENTF_KEYUP;

        SendInput(4, inputs, Marshal.SizeOf(typeof(INPUT)));
    }

    public static void SendCtrlC() { SendCtrlCombo(VK_C); }
    public static void SendCtrlV() { SendCtrlCombo(VK_V); }

    public static string GetActiveProcessName() {
        IntPtr hwnd = GetForegroundWindow();
        if (hwnd == IntPtr.Zero) return "";
        uint pid = 0;
        GetWindowThreadProcessId(hwnd, out pid);
        if (pid == 0) return "";
        try {
            return Process.GetProcessById((int)pid).ProcessName;
        } catch {
            return "";
        }
    }

    public static string GetActiveWindowTitle() {
        IntPtr hwnd = GetForegroundWindow();
        if (hwnd == IntPtr.Zero) return "";
        StringBuilder sb = new StringBuilder(512);
        GetWindowText(hwnd, sb, sb.Capacity);
        return sb.ToString();
    }

    public static bool AreKeysDown(int[] vks) {
        foreach (int vk in vks) {
            if ((GetAsyncKeyState(vk) & 0x8000) == 0) return false;
        }
        return vks.Length > 0;
    }
}
"@

Add-Type -TypeDefinition $csharp -Language CSharp

[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
[Console]::InputEncoding = [System.Text.Encoding]::UTF8

$readyObj = @{ event = "ready" } | ConvertTo-Json -Compress
[Console]::Out.WriteLine($readyObj)
[Console]::Out.Flush()

while (($line = [Console]::In.ReadLine()) -ne $null) {
    if ([string]::IsNullOrWhiteSpace($line)) { continue }
    try {
        $req = $line | ConvertFrom-Json
        $id = $req.id
        $cmd = $req.cmd

        if ($cmd -eq "get_active_app") {
            $proc = [SaywiseWin32]::GetActiveProcessName()
            $title = [SaywiseWin32]::GetActiveWindowTitle()
            $resp = @{ id = $id; ok = $true; processName = $proc; windowTitle = $title } | ConvertTo-Json -Compress
            [Console]::Out.WriteLine($resp)
        }
        elseif ($cmd -eq "paste_text") {
            $text = [string]$req.text
            $preserve = if ($null -ne $req.preserveClipboard) { [bool]$req.preserveClipboard } else { $true }
            $prevClip = $null
            $hadText = $false
            if ($preserve) {
                try {
                    if ([System.Windows.Forms.Clipboard]::ContainsText()) {
                        $prevClip = [System.Windows.Forms.Clipboard]::GetText()
                        $hadText = $true
                    }
                } catch {}
            }

            [System.Windows.Forms.Clipboard]::SetText($text)
            Start-Sleep -Milliseconds 35
            [SaywiseWin32]::SendCtrlV()
            Start-Sleep -Milliseconds 90

            if ($preserve) {
                try {
                    if ($hadText -and $null -ne $prevClip) {
                        [System.Windows.Forms.Clipboard]::SetText($prevClip)
                    }
                } catch {}
            }

            $resp = @{ id = $id; ok = $true } | ConvertTo-Json -Compress
            [Console]::Out.WriteLine($resp)
        }
        elseif ($cmd -eq "type_text") {
            $text = [string]$req.text
            [SaywiseWin32]::SendUnicodeText($text)
            $resp = @{ id = $id; ok = $true } | ConvertTo-Json -Compress
            [Console]::Out.WriteLine($resp)
        }
        elseif ($cmd -eq "cred_write") {
            $target = [string]$req.target
            $secret = [string]$req.secret
            $ok = [SaywiseWin32]::WriteCredential($target, $secret)
            $resp = @{ id = $id; ok = $ok } | ConvertTo-Json -Compress
            [Console]::Out.WriteLine($resp)
        }
        elseif ($cmd -eq "cred_read") {
            $target = [string]$req.target
            $secret = [SaywiseWin32]::ReadCredential($target)
            $resp = @{ id = $id; ok = $true; secret = $secret } | ConvertTo-Json -Compress
            [Console]::Out.WriteLine($resp)
        }
        elseif ($cmd -eq "cred_delete") {
            $target = [string]$req.target
            $ok = [SaywiseWin32]::DeleteCredential($target)
            $resp = @{ id = $id; ok = $true; deleted = $ok } | ConvertTo-Json -Compress
            [Console]::Out.WriteLine($resp)
        }
        elseif ($cmd -eq "capture_selection") {
            $prevClip = $null
            $hadText = $false
            try {
                if ([System.Windows.Forms.Clipboard]::ContainsText()) {
                    $prevClip = [System.Windows.Forms.Clipboard]::GetText()
                    $hadText = $true
                }
                [System.Windows.Forms.Clipboard]::Clear()
            } catch {}

            [SaywiseWin32]::SendCtrlC()
            Start-Sleep -Milliseconds 80
            $selected = ""
            try {
                if ([System.Windows.Forms.Clipboard]::ContainsText()) {
                    $selected = [System.Windows.Forms.Clipboard]::GetText()
                }
            } catch {}

            try {
                if ($hadText -and $null -ne $prevClip) {
                    [System.Windows.Forms.Clipboard]::SetText($prevClip)
                }
            } catch {}

            $resp = @{ id = $id; ok = $true; selectedText = $selected } | ConvertTo-Json -Compress
            [Console]::Out.WriteLine($resp)
        }
        elseif ($cmd -eq "watch_ptt_release") {
            $vks = @($req.vks | ForEach-Object { [int]$_ })
            while ([SaywiseWin32]::AreKeysDown($vks)) {
                Start-Sleep -Milliseconds 30
            }
            $resp = @{ id = $id; ok = $true; released = $true } | ConvertTo-Json -Compress
            [Console]::Out.WriteLine($resp)
        }
        else {
            $resp = @{ id = $id; ok = $false; error = "Unknown command" } | ConvertTo-Json -Compress
            [Console]::Out.WriteLine($resp)
        }
    } catch {
        $errMsg = $_.Exception.Message
        $resp = @{ id = $req.id; ok = $false; error = $errMsg } | ConvertTo-Json -Compress
        [Console]::Out.WriteLine($resp)
    }
    [Console]::Out.Flush()
}
`;

export function acceleratorToWin32Vks(accelerator: string): number[] {
  const parts = accelerator.split('+').map((p) => p.trim().toLowerCase());
  const vks: number[] = [];
  for (const part of parts) {
    if (part === 'control' || part === 'ctrl' || part === 'commandorcontrol') vks.push(0x11);
    else if (part === 'shift') vks.push(0x10);
    else if (part === 'alt') vks.push(0x12);
    else if (part === 'space') vks.push(0x20);
    else if (part === 'super' || part === 'meta' || part === 'win') vks.push(0x5b);
    else if (part.length === 1) {
      const code = part.toUpperCase().charCodeAt(0);
      if ((code >= 65 && code <= 90) || (code >= 48 && code <= 57)) vks.push(code);
    }
  }
  return vks;
}

interface PendingRequest {
  resolve: (value: Record<string, unknown>) => void;
  reject: (reason: Error) => void;
}

/**
 * Windows native helper service communicating over stdin/stdout JSON lines
 * for Win32 foreground window detection, SendInput text insertion, and Credential Manager access.
 */
export class WindowsNativeHelper extends EventEmitter {
  private proc: ChildProcessWithoutNullStreams | null = null;
  private pending = new Map<string, PendingRequest>();
  private reqSeq = 0;
  private ready = false;
  private shuttingDown = false;

  start(): void {
    if (process.platform !== 'win32' || this.proc) return;
    const encoded = Buffer.from(PS_HELPER_SCRIPT, 'utf16le').toString('base64');
    this.proc = spawn(
      'powershell.exe',
      ['-NoProfile', '-STA', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded],
      { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true }
    );

    const rl = readline.createInterface({ input: this.proc.stdout });
    rl.on('line', (line) => {
      if (!line.trim()) return;
      try {
        const msg = JSON.parse(line) as Record<string, unknown>;
        if (msg.event === 'ready') {
          this.ready = true;
          this.emit('ready');
          return;
        }
        const id = typeof msg.id === 'string' ? msg.id : null;
        if (id && this.pending.has(id)) {
          const req = this.pending.get(id)!;
          this.pending.delete(id);
          if (msg.ok) req.resolve(msg);
          else req.reject(new Error(String(msg.error || 'Helper error')));
        }
      } catch (err) {
        console.error('[WinHelper] Failed to parse line:', line, err);
      }
    });

    this.proc.stderr.on('data', (chunk) => {
      const text = chunk.toString().trim();
      if (text) console.warn('[WinHelper stderr]', text);
    });

    this.proc.on('close', () => {
      this.ready = false;
      this.proc = null;
      this.emit('disconnected');
      for (const [, req] of this.pending) {
        req.reject(new Error('Helper process closed'));
      }
      this.pending.clear();
      if (!this.shuttingDown) {
        setTimeout(() => this.start(), 2000);
      }
    });
  }

  isReady(): boolean {
    return this.ready && this.proc !== null;
  }

  stop(): void {
    this.shuttingDown = true;
    if (this.proc) {
      this.proc.kill();
      this.proc = null;
    }
  }

  private sendCommand(
    cmd: string,
    payload: Record<string, unknown> = {},
    timeoutMs = 5000
  ): Promise<Record<string, unknown>> {
    if (!this.proc || !this.ready) {
      return Promise.reject(new Error('Windows native helper is not ready'));
    }
    const id = `req-${++this.reqSeq}`;
    return new Promise((resolve, reject) => {
      const timer =
        timeoutMs > 0
          ? setTimeout(() => {
              this.pending.delete(id);
              reject(new Error(`Helper command ${cmd} timed out`));
            }, timeoutMs)
          : null;

      this.pending.set(id, {
        resolve: (v) => {
          if (timer) clearTimeout(timer);
          resolve(v);
        },
        reject: (e) => {
          if (timer) clearTimeout(timer);
          reject(e);
        },
      });

      this.proc!.stdin.write(`${JSON.stringify({ id, cmd, ...payload })}\n`);
    });
  }

  async getActiveApp(): Promise<{ processName: string; windowTitle: string }> {
    const res = await this.sendCommand('get_active_app');
    return {
      processName: String(res.processName ?? ''),
      windowTitle: String(res.windowTitle ?? ''),
    };
  }

  async pasteText(text: string, preserveClipboard = true): Promise<void> {
    await this.sendCommand('paste_text', { text, preserveClipboard }, 8000);
  }

  async typeText(text: string): Promise<void> {
    await this.sendCommand('type_text', { text }, 15000);
  }

  async writeCredential(target: string, secret: string): Promise<boolean> {
    const res = await this.sendCommand('cred_write', { target, secret });
    return Boolean(res.ok);
  }

  async readCredential(target: string): Promise<string> {
    const res = await this.sendCommand('cred_read', { target });
    return String(res.secret ?? '');
  }

  async deleteCredential(target: string): Promise<boolean> {
    const res = await this.sendCommand('cred_delete', { target });
    return Boolean(res.deleted);
  }

  async captureSelection(): Promise<string> {
    const res = await this.sendCommand('capture_selection');
    return String(res.selectedText ?? '');
  }

  async watchPttRelease(accelerator: string): Promise<void> {
    const vks = acceleratorToWin32Vks(accelerator);
    if (vks.length === 0) return;
    await this.sendCommand('watch_ptt_release', { vks }, 0);
  }
}
