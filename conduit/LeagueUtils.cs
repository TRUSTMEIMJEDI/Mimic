using System;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Management;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;

namespace Conduit
{
    /**
     * Some static utilities used to interact/query the state of the league client process.
     */
    static class LeagueUtils
    {
        // League passes these quoted ("--app-port=123") or unquoted (--app-port=123), depending on how it was started.
        private static readonly Regex AUTH_TOKEN_REGEX = new Regex("--remoting-auth-token=([^\\s\"]+)");
        private static readonly Regex PORT_REGEX = new Regex("--app-port=(\\d+)");

        public const string ADMIN_PROBLEM = "League is running as administrator; run Conduit as administrator too";

        /**
         * Returns the remoting auth token and port of the current league client, or null if it is
         * not running or its details could not be read. In the latter case, problem says why
         * (otherwise it is null).
         */
        public static (string AuthToken, string Port)? GetLeagueStatus(out string problem)
        {
            problem = null;

            // Find the LeagueClientUx process.
            var processes = Process.GetProcessesByName("LeagueClientUx");
            try
            {
                foreach (var p in processes)
                {
                    var status = GetStatus(p, out problem);
                    if (status != null) return status;
                }
            }
            finally
            {
                foreach (var p in processes) p.Dispose();
            }

            // LeagueClientUx process was not found, or we could not read its details.
            return null;
        }

        private static (string AuthToken, string Port)? GetStatus(Process p, out string problem)
        {
            problem = null;

            string commandLine = null;
            try
            {
                // Use WMI to figure out its command line. It is null when League runs as administrator and we do not.
                using (var mos = new ManagementObjectSearcher("SELECT CommandLine FROM Win32_Process WHERE ProcessId = " + p.Id))
                using (var moc = mos.Get())
                {
                    commandLine = moc.OfType<ManagementObject>().FirstOrDefault()?["CommandLine"] as string;
                }
            }
            catch (Exception e)
            {
                DebugLogger.Global.WriteWarning($"Could not read the LeagueClientUx command line: {e.Message}");
            }

            var credentials = ReadCommandLineCredentials(commandLine) ?? ReadLockfile(p.Id);
            if (credentials != null) return credentials;

            problem = commandLine == null && !Administrator.IsAdmin()
                ? ADMIN_PROBLEM
                : "League is running, but Conduit could not read its connection details";
            return null;
        }

        /**
         * The token and port in the League command line, or null if either is missing.
         */
        private static (string AuthToken, string Port)? ReadCommandLineCredentials(string commandLine)
        {
            if (string.IsNullOrEmpty(commandLine)) return null;

            var token = AUTH_TOKEN_REGEX.Match(commandLine);
            var port = PORT_REGEX.Match(commandLine);
            if (!token.Success || !port.Success || !IsPort(port.Groups[1].Value)) return null;

            return (token.Groups[1].Value, port.Groups[1].Value);
        }

        /**
         * The token and port in the lockfile League writes next to LeagueClientUx.exe
         * ("name:pid:port:password:protocol"), or null if there is none.
         */
        private static (string AuthToken, string Port)? ReadLockfile(int processId)
        {
            var executable = GetExecutablePath(processId);
            if (executable == null) return null;

            var path = Path.Combine(Path.GetDirectoryName(executable), "lockfile");
            try
            {
                if (!File.Exists(path)) return null;

                // League keeps the lockfile open, so share access instead of File.ReadAllText.
                string contents;
                using (var stream = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete))
                using (var reader = new StreamReader(stream))
                {
                    contents = reader.ReadToEnd();
                }

                var fields = contents.Trim().Split(':');
                if (fields.Length < 5 || !IsPort(fields[2]) || fields[3].Length == 0) return null;

                return (fields[3], fields[2]);
            }
            catch (Exception e)
            {
                DebugLogger.Global.WriteWarning($"Could not read the League lockfile {path}: {e.Message}");
                return null;
            }
        }

        private static bool IsPort(string value)
        {
            return int.TryParse(value, out var port) && port > 0 && port <= 65535;
        }

        /**
         * The full path of a process' executable. Unlike Process.MainModule, this also works for a
         * process that runs as administrator while we do not.
         */
        private static string GetExecutablePath(int processId)
        {
            var handle = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, processId);
            if (handle == IntPtr.Zero) return null;

            try
            {
                var buffer = new StringBuilder(1024);
                var size = buffer.Capacity;
                return QueryFullProcessImageName(handle, 0, buffer, ref size) ? buffer.ToString(0, size) : null;
            }
            finally
            {
                CloseHandle(handle);
            }
        }

        private const int PROCESS_QUERY_LIMITED_INFORMATION = 0x1000;

        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern IntPtr OpenProcess(int access, bool inheritHandle, int processId);

        [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode, EntryPoint = "QueryFullProcessImageNameW")]
        private static extern bool QueryFullProcessImageName(IntPtr process, int flags, StringBuilder name, ref int size);

        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern bool CloseHandle(IntPtr handle);
    }
}
