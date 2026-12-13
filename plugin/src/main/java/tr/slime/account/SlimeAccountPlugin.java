package tr.slime.account;

import net.kyori.adventure.text.Component;
import net.kyori.adventure.text.event.ClickEvent;
import net.kyori.adventure.text.format.NamedTextColor;
import org.bukkit.Bukkit;
import org.bukkit.configuration.file.YamlConfiguration;
import org.bukkit.entity.Player;
import org.bukkit.event.EventHandler;
import org.bukkit.event.Listener;
import org.bukkit.event.player.PlayerJoinEvent;
import org.bukkit.plugin.java.JavaPlugin;

import java.io.File;
import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.regex.Pattern;

public final class SlimeAccountPlugin extends JavaPlugin implements Listener {
    private final Set<UUID> authenticated = ConcurrentHashMap.newKeySet();
    private HttpClient http;
    private File sessionFile;
    private YamlConfiguration sessions;

    @Override public void onEnable() {
        saveDefaultConfig();
        http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build();
        sessionFile = new File(getDataFolder(), "sessions.yml");
        sessions = YamlConfiguration.loadConfiguration(sessionFile);
        if (getCommand("giris") != null) getCommand("giris").setExecutor(new LoginCommand(this));
        Bukkit.getPluginManager().registerEvents(this, this);
        getLogger().info("SlimeAccount etkin. Site: " + getConfig().getString("site-url"));
    }

    @EventHandler public void onJoin(PlayerJoinEvent event) {
        Player player = event.getPlayer();
        if (!getConfig().getBoolean("remember-uuid-sessions", true) || !Bukkit.getOnlineMode()) {
            promptRegistration(player); return;
        }
        String key = player.getUniqueId().toString();
        if (!sessions.getBoolean("accounts." + key, false)) { promptRegistration(player); return; }
        Bukkit.getScheduler().runTaskAsynchronously(this, () -> {
            boolean valid = callApi("/api/minecraft/session", player.getUniqueId(), player.getName(), null);
            Bukkit.getScheduler().runTask(this, () -> {
                if (!player.isOnline()) return;
                if (valid) {
                    authenticated.add(player.getUniqueId());
                    player.sendMessage(Component.text("SlimeMC hesabın doğrulandı. İyi oyun!", NamedTextColor.GREEN));
                } else {
                    authenticated.remove(player.getUniqueId());
                    sessions.set("accounts." + key, null);
                    saveSessions();
                    promptRegistration(player);
                }
            });
        });
    }

    void promptRegistration(Player player) {
        String url = getConfig().getString("register-url", "https://slime-magaza-web.onrender.com/register");
        player.sendMessage(Component.text("SlimeMC hesabın yok mu? ", NamedTextColor.YELLOW)
                .append(Component.text("[Kayıt olmak için tıkla]", NamedTextColor.GREEN)
                        .clickEvent(ClickEvent.openUrl(url))));
        player.sendMessage(Component.text("Kayıttan sonra /giriş <e-posta> <şifre> komutunu kullan.", NamedTextColor.GRAY));
    }

    boolean callApi(String path, UUID uuid, String username, String[] credentials) {
        String base = getConfig().getString("api-base-url", "").replaceAll("/+$", "");
        String apiKey = getConfig().getString("api-key", "");
        if (base.isBlank() || apiKey.isBlank()) {
            getLogger().warning("API ayarı eksik: config.yml içindeki api-base-url ve api-key kontrol edilmeli.");
            return false;
        }
        StringBuilder json = new StringBuilder("{")
                .append("\"uuid\":\"").append(uuid).append("\",")
                .append("\"username\":\"").append(jsonEscape(username)).append("\"");
        if (credentials != null) {
            json.append(",\"email\":\"").append(jsonEscape(credentials[0])).append("\"");
            json.append(",\"password\":\"").append(jsonEscape(credentials[1])).append("\"");
        }
        json.append("}");
        int timeout = Math.max(3, getConfig().getInt("request-timeout-seconds", 8));
        try {
            HttpRequest request = HttpRequest.newBuilder(URI.create(base + path))
                    .timeout(Duration.ofSeconds(timeout))
                    .header("Content-Type", "application/json")
                    .header("X-API-Key", apiKey)
                    .POST(HttpRequest.BodyPublishers.ofString(json.toString()))
                    .build();
            HttpResponse<String> response = http.send(request, HttpResponse.BodyHandlers.ofString());
            return response.statusCode() >= 200 && response.statusCode() < 300
                    && Pattern.compile("\"ok\"\\s*:\\s*true").matcher(response.body()).find();
        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt();
            return false;
        } catch (Exception ex) {
            getLogger().warning("Hesap API bağlantısı başarısız: " + ex.getClass().getSimpleName());
            return false;
        }
    }

    static String jsonEscape(String value) {
        return value.replace("\\", "\\\\").replace("\"", "\\\"")
                .replace("\n", "\\n").replace("\r", "\\r");
    }

    void login(Player player, String email, String password) {
        Bukkit.getScheduler().runTaskAsynchronously(this, () -> {
            boolean ok = callApi("/api/minecraft/login", player.getUniqueId(), player.getName(),
                    new String[]{email, password});
            Bukkit.getScheduler().runTask(this, () -> {
                if (!player.isOnline()) return;
                if (ok) {
                    authenticated.add(player.getUniqueId());
                    if (getConfig().getBoolean("remember-uuid-sessions", true) && Bukkit.getOnlineMode()) {
                        sessions.set("accounts." + player.getUniqueId(), true);
                        saveSessions();
                    }
                    player.sendMessage(Component.text("Giriş başarılı! Hesabın bu UUID ile eşleştirildi.", NamedTextColor.GREEN));
                } else {
                    player.sendMessage(Component.text("Giriş başarısız. E-posta/şifreyi veya site API ayarlarını kontrol et.", NamedTextColor.RED));
                }
            });
        });
    }

    private void saveSessions() {
        try { sessions.save(sessionFile); }
        catch (IOException ex) { getLogger().severe("Oturum dosyası kaydedilemedi: " + ex.getMessage()); }
    }

    public boolean isAuthenticated(UUID uuid) { return authenticated.contains(uuid); }
}