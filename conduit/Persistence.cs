using Microsoft.Win32;
using System;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Security.Cryptography;
using System.Text;
using System.Xml.Serialization;

namespace Conduit
{
    /**
     * Class responsible for handling filesystem persistence. In particular, this stores our access code and keypairs.
     */
    class Persistence
    {
        public static string DATA_DIRECTORY = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "Mimic");

        // Left by older versions that connected through Rift. Only read, to keep the same access code.
        private static readonly string RIFT_TOKEN_PATH = Path.Combine(DATA_DIRECTORY, "token");
        private static readonly string CODE_PATH = Path.Combine(DATA_DIRECTORY, "code");
        private static readonly object CODE_LOCK = new object();
        private static string accessCode;
        private static readonly string KEYPAIR_PATH = Path.Combine(DATA_DIRECTORY, "keys");
        private static readonly string DEVICES_PATH = Path.Combine(DATA_DIRECTORY, "devices");
        private static readonly RegistryKey BOOT_KEY = Registry.CurrentUser.OpenSubKey("SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Run", true);

        static Persistence()
        {
            // Create directory if needed.
            if (!Directory.Exists(DATA_DIRECTORY)) Directory.CreateDirectory(DATA_DIRECTORY);
        }

        /**
         * Returns the code a phone enters (or gets from the QR code) to connect to this computer.
         * Made once and kept. A computer that used Rift before keeps the code Rift gave it.
         */
        public static string GetAccessCode()
        {
            lock (CODE_LOCK)
            {
                if (accessCode != null) return accessCode;

                try
                {
                    if (File.Exists(CODE_PATH))
                    {
                        var stored = File.ReadAllText(CODE_PATH).Trim();
                        if (stored.Length == 6 && stored.All(char.IsDigit)) return accessCode = stored;
                    }
                }
                catch
                {
                    // Unreadable, make a new one below.
                }

                var code = CodeFromRiftToken() ?? RandomNumberGenerator.GetInt32(100000, 1000000).ToString();
                try
                {
                    File.WriteAllText(CODE_PATH, code);
                }
                catch
                {
                    // Keep using it for this run; a new one is made next start if it could not be saved.
                }

                return accessCode = code;
            }
        }

        /**
         * The code inside the JWT that Rift gave this computer, if it ever connected to Rift.
         */
        private static string CodeFromRiftToken()
        {
            try
            {
                if (!File.Exists(RIFT_TOKEN_PATH)) return null;

                var base64Json = File.ReadAllText(RIFT_TOKEN_PATH).Split('.')[1].Replace('-', '+').Replace('_', '/');

                // JWTs are stored without padding =s.
                var jsonContents = Encoding.UTF8.GetString(Convert.FromBase64String(base64Json.PadRight(4 * ((base64Json.Length + 3) / 4), '=')));
                string code = SimpleJson.DeserializeObject<dynamic>(jsonContents)["code"];
                return code != null && code.Length == 6 && code.All(char.IsDigit) ? code : null;
            }
            catch
            {
                return null;
            }
        }

        /**
         * Checks if the specified device UUID has been seen and approved before.
         */
        public static bool IsDeviceApproved(string deviceUUID)
        {
            try
            {
                if (!File.Exists(DEVICES_PATH)) return false;

                var contents = File.ReadAllLines(DEVICES_PATH);
                return contents.Any(x => x == deviceUUID);
            }
            catch
            {
                // Ignore errors.
                return false;
            }
        }

        /**
         * Adds the specified device UUID to the list of approved devices. Note: this
         * does not check if the device was previously approved, calling this with an
         * approved device will lead to duplicate entries.
         */
        public static void ApproveDevice(string deviceUUID)
        {
            try
            {
                // Simply append the UUID to the list of approved devices. This will
                // create the file if it did not yet exist.
                File.AppendAllText(DEVICES_PATH, deviceUUID + "\n");
            }
            catch
            {
                // Ignore errors.
            }
        }

        /**
         * The number of different devices approved on this PC.
         */
        public static int ApprovedDeviceCount()
        {
            try
            {
                if (!File.Exists(DEVICES_PATH)) return 0;

                return File.ReadAllLines(DEVICES_PATH).Where(x => x.Length > 0).Distinct().Count();
            }
            catch
            {
                return 0;
            }
        }

        /**
         * Forgets every approved device, so each phone has to be approved again the next time it
         * connects. Phones that are connected now stay connected. Throws if the list could not be deleted.
         */
        public static void ForgetApprovedDevices()
        {
            if (File.Exists(DEVICES_PATH)) File.Delete(DEVICES_PATH);
        }

        /**
         * Checks if conduit is configured to launch at startup.
         */
        public static bool LaunchesAtStartup()
        {
            // Update path to current executable if we moved.
            var exists = BOOT_KEY.GetValue(Program.APP_NAME) != null;

            if (exists)
            {
                BOOT_KEY.SetValue(Program.APP_NAME, "\"" + Environment.ProcessPath + "\"");
            }

            return exists;
        }

        /**
         * Toggles whether or not mimic should launch at startup.
         */
        public static void ToggleLaunchAtStartup()
        {
            if (LaunchesAtStartup())
            {
                BOOT_KEY.DeleteValue(Program.APP_NAME);
            } else
            {
                BOOT_KEY.SetValue(Program.APP_NAME, "\"" + Environment.ProcessPath + "\"");
            }
        }

        /**
         * Either loads the stored keys into a new RSACryptoServiceProvider, or generates
         * new keys and stores them.
         */
        public static RSACryptoServiceProvider GetRSAProvider()
        {
            try
            {
                // The stored file doesn't exist, generate a new one.
                if (!File.Exists(KEYPAIR_PATH)) return GenerateAndStoreKeys();

                // Else, import from XML.
                var reader = new StringReader(File.ReadAllText(KEYPAIR_PATH));
                var deserializer = new XmlSerializer(typeof(RSAParameters));
                var rsaParams = (RSAParameters) deserializer.Deserialize(reader);

                var provider = new RSACryptoServiceProvider();
                provider.ImportParameters(rsaParams);

                return provider;
            }
            catch
            {
                // Something bad happened. Regen our keys.
                return GenerateAndStoreKeys();
            }
        }

        /**
         * Utility helper to generate and store a new set of 2048bit RSA keys.
         */
        private static RSACryptoServiceProvider GenerateAndStoreKeys()
        {
            var provider = new RSACryptoServiceProvider(2048);

            // Write the constants as XML to file.
            var writer = new StringWriter();
            var serializer = new XmlSerializer(typeof(RSAParameters));
            serializer.Serialize(writer, provider.ExportParameters(true));
            File.WriteAllText(KEYPAIR_PATH, writer.ToString());

            return provider;
        }
    }
}
