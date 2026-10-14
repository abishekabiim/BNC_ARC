"""Run ONE CAD-kernel job (BNC CAD / FreeCAD command line) the way this project's owner asked for it:
one at a time, at the lowest CPU priority, in the foreground, and never outliving the script that started it.

usage:
  python run_low_priority.py [--env NAME=VALUE ...] [--timeout SECONDS] <program> [args...]

examples:
  python run_low_priority.py --timeout 600 "C:/Program Files/BNC CAD/bin/BNCCADcmd.exe" probe.py
  python run_low_priority.py --env ARC_PARAM_DEBUG=C:/temp/trace.txt --timeout 900 "C:/Program Files/BNC CAD/bin/BNCCADcmd.exe" \
      reverse-cad/backend/tools/parametric/arc_parametric.py payload.json out.FCStd

Why each part is here:
- "one at a time": a kernel left running by an interrupted session once worked on for 20 minutes beside the next
  run and overwrote its output files. If a BNCCADcmd / BNCCAD / FreeCADCmd process is running, nothing is started
  (exit 3). A FreeCAD GUI window the owner has open (FreeCAD.exe) is not a kernel job and does not block.
- "lowest priority": kernel runs made the owner's PC stick while they worked. The idle priority class is
  inherited by everything the program starts.
- "never outliving": the program is put in a Windows job object that is killed when this script ends, however
  it ends. On a timeout it is killed with p.kill() - on the original machine tasklist / taskkill / wmic fail.
- ARC_PARAM_PARENT is set to this script's pid: the parametric converter ends itself when its runner dies.
"""
import ctypes
import os
import subprocess
import sys
import time

IDLE_PRIORITY_CLASS = 0x00000040


def running_kernels():
    if os.name != "nt":
        return []
    out = subprocess.run(
        ["powershell", "-NoProfile", "-Command",
         "@(Get-Process -Name BNCCADcmd,BNCCAD,FreeCADCmd -ErrorAction SilentlyContinue | ForEach-Object { $_.Id }) -join ','"],
        capture_output=True, text=True).stdout.strip()
    return [int(x) for x in out.split(",") if x.strip().isdigit()]


_jobs = []


def tie_to_this_script(p):
    """Kill the started process (and all it starts) when this script's handle to the job closes."""
    if os.name != "nt":
        return p
    try:
        import ctypes.wintypes as w

        class IO(ctypes.Structure):
            _fields_ = [(n, ctypes.c_ulonglong) for n in ("a", "b", "c", "d", "e", "f")]

        class BASIC(ctypes.Structure):
            _fields_ = [("PerProcessUserTimeLimit", ctypes.c_longlong), ("PerJobUserTimeLimit", ctypes.c_longlong),
                        ("LimitFlags", w.DWORD), ("MinimumWorkingSetSize", ctypes.c_size_t),
                        ("MaximumWorkingSetSize", ctypes.c_size_t), ("ActiveProcessLimit", w.DWORD),
                        ("Affinity", ctypes.c_size_t), ("PriorityClass", w.DWORD), ("SchedulingClass", w.DWORD)]

        class EXT(ctypes.Structure):
            _fields_ = [("Basic", BASIC), ("Io", IO), ("ProcessMemoryLimit", ctypes.c_size_t),
                        ("JobMemoryLimit", ctypes.c_size_t), ("PeakProcessMemoryUsed", ctypes.c_size_t),
                        ("PeakJobMemoryUsed", ctypes.c_size_t)]

        k32 = ctypes.WinDLL("kernel32", use_last_error=True)
        k32.CreateJobObjectW.restype = w.HANDLE
        k32.CreateJobObjectW.argtypes = [ctypes.c_void_p, w.LPCWSTR]
        k32.SetInformationJobObject.argtypes = [w.HANDLE, ctypes.c_int, ctypes.c_void_p, w.DWORD]
        k32.AssignProcessToJobObject.argtypes = [w.HANDLE, w.HANDLE]
        job = k32.CreateJobObjectW(None, None)
        info = EXT()
        info.Basic.LimitFlags = 0x2000  # JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
        ok = k32.SetInformationJobObject(job, 9, ctypes.byref(info), ctypes.sizeof(info)) \
            and k32.AssignProcessToJobObject(job, int(p._handle))
        if not ok:
            print("(the kernel could not be tied to this script: error %d)" % ctypes.get_last_error())
        _jobs.append(job)
    except Exception as e:  # noqa: BLE001 - a missing tie is reported, never fatal
        print("(the kernel could not be tied to this script: %s)" % e)
    return p


def main(argv):
    args = list(argv)
    env = dict(os.environ)
    timeout = 900.0
    while args and args[0] in ("--env", "--timeout"):
        if args[0] == "--env":
            k, v = args[1].split("=", 1)
            env[k] = v
        else:
            timeout = float(args[1])
        args = args[2:]
    if not args:
        print(__doc__)
        return 2
    pids = running_kernels()
    if pids:
        print("NOT STARTED: a CAD kernel is already running (pid %s) - one at a time. "
              "If it is an orphan of an interrupted run, end it with PowerShell Stop-Process -Id <pid>."
              % ", ".join(map(str, pids)))
        return 3
    env["ARC_PARAM_PARENT"] = str(os.getpid())
    flags = IDLE_PRIORITY_CLASS if os.name == "nt" else 0
    t0 = time.time()
    p = tie_to_this_script(subprocess.Popen(args, env=env, creationflags=flags,
                                            stdout=subprocess.PIPE, stderr=subprocess.STDOUT))
    try:
        out, _ = p.communicate(timeout=timeout)
    except subprocess.TimeoutExpired:
        p.kill()
        try:
            out, _ = p.communicate(timeout=20)
        except Exception:  # noqa: BLE001
            out = b""
        out += b"\n[run_low_priority] stopped after %d s\n" % timeout
    sys.stdout.buffer.write(out)
    sys.stdout.buffer.flush()
    print("[run_low_priority] exit %s, %.1f s" % (p.returncode, time.time() - t0))
    return 0 if p.returncode == 0 else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
