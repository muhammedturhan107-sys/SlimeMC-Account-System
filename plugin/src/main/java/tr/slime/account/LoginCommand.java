package tr.slime.account;

import net.kyori.adventure.text.Component;
import net.kyori.adventure.text.format.NamedTextColor;
import org.bukkit.command.Command;
import org.bukkit.command.CommandExecutor;
import org.bukkit.command.CommandSender;
import org.bukkit.entity.Player;

public final class LoginCommand implements CommandExecutor {
    private final SlimeAccountPlugin plugin;
    public LoginCommand(SlimeAccountPlugin plugin) { this.plugin = plugin; }

    @Override public boolean onCommand(CommandSender sender, Command command, String label, String[] args) {
        if (!(sender instanceof Player player)) {
            sender.sendMessage("Bu komut sadece oyun içinden kullanılabilir."); return true;
        }
        if (args.length != 2) {
            player.sendMessage(Component.text("Kullanım: /giriş <e-posta> <şifre>", NamedTextColor.YELLOW));
            return true;
        }
        if (plugin.isAuthenticated(player.getUniqueId())) {
            player.sendMessage(Component.text("Zaten giriş yaptın.", NamedTextColor.GREEN)); return true;
        }
        if (args[0].length() > 254 || args[1].length() < 8 || args[1].length() > 128) {
            player.sendMessage(Component.text("E-posta veya şifre biçimi geçersiz.", NamedTextColor.RED)); return true;
        }
        plugin.login(player, args[0], args[1]);
        player.sendMessage(Component.text("Hesap doğrulanıyor...", NamedTextColor.GRAY));
        return true;
    }
}