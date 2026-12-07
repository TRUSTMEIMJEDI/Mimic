using System;
using System.Diagnostics;
using System.Linq;
using System.Management;
using System.Text.RegularExpressions;

namespace Conduit
{
    /**
     * Some static utilities used to interact/query the state of the league client process.
     */
    static class LeagueUtils
    {
        private static Regex AUTH_TOKEN_REGEX = new Regex("\"--remoting-auth-token=(.+?)\"");
        private static Regex PORT_REGEX = new Regex("\"--app-port=(\\d+?)\"");

        /**
         * Returns the remoting auth token and port of the current league client.
         * Returns null if the current league client is not running.
         */
        public static (string AuthToken, string Port)? GetLeagueStatus()
        {
            // Find the LeagueClientUx process.
            var processes = Process.GetProcessesByName("LeagueClientUx");
            try
            {
                foreach (var p in processes)
                {
                    var status = GetStatus(p);
                    if (status != null) return status;
                }
            }
            finally
            {
                foreach (var p in processes) p.Dispose();
            }

            // LeagueClientUx process was not found. Return null.
            return null;
        }

        private static (string AuthToken, string Port)? GetStatus(Process p)
        {
            // Use WMI to figure out its command line.
            using (var mos = new ManagementObjectSearcher("SELECT CommandLine FROM Win32_Process WHERE ProcessId = " + p.Id.ToString()))
            using (var moc = mos.Get())
            {
                var commandLine = (string)moc.OfType<ManagementObject>().First()["CommandLine"];
                if (commandLine == null) // We can't get the commandline sometimes without admin access, so let's elevate
                {
                    if (Administrator.IsAdmin())
                    {
                        DebugLogger.Global.WriteError("We cannot determine why the commandline is null! Cannot get the League of Legends information from this process!");
                        return null;
                    }
                    else
                    {
                        Administrator.Elevate();
                    }
                }

                try
                {
                    var authToken = AUTH_TOKEN_REGEX.Match(commandLine).Groups[1].Value;
                    var port = PORT_REGEX.Match(commandLine).Groups[1].Value;
                    // Use regex to extract data, return it.
                    return (authToken, port);
                }
                catch (Exception e)
                {
                    DebugLogger.Global.WriteError($"Error while trying to get the status for LeagueClientUx: {e.ToString()}\n\n(CommandLine = {commandLine})");
                }
            }

            return null;
        }
    }
}
