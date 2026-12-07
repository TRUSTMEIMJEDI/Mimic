using System;
using System.IO;

namespace Conduit
{
    public class DebugLogger
    {
        /**
         * The file the global log is written to.
         */
        public static readonly string FilePath = Path.Combine(Persistence.DATA_DIRECTORY, "global.txt");

        public static DebugLogger Global = new DebugLogger("global.txt");

        // Written to from many threads (League, Rift and UI), so all access goes through a synchronized wrapper.
        private readonly TextWriter writer;

        public DebugLogger(string fileName)
        {
            var stream = new StreamWriter(Path.Combine(Persistence.DATA_DIRECTORY, fileName), true);
            stream.AutoFlush = true;
            writer = TextWriter.Synchronized(stream);
            writer.WriteLine($"\n\n\n --- {DateTime.Now.ToString("dd/MM/yyyy HH:mm:ss")} --- ");
            writer.WriteLine($"Started logging to {fileName}...");
        }

        public void WriteError(string error)
        {
            writer.WriteLine($"[ERROR {DateTime.Now.ToString("HH:mm:ss")}] {error}");
        }

        public void WriteMessage(string message)
        {
            writer.WriteLine($"[MSG {DateTime.Now.ToString("HH:mm:ss")}] {message}");
        }

        public void WriteWarning(string warning)
        {
            writer.WriteLine($"[WRN {DateTime.Now.ToString("HH:mm:ss")}] {warning}");
        }
    }
}
