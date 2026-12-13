// Teste: abre o Manga Dash usando o navegador Edge que já vem no Windows (WebView2),
// do mesmo jeito que o celular usa o Chrome do Android. Sem nenhum ajuste: é o Edge como ele é.
using System;
using System.IO;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

static class Programa
{
    [STAThread]
    static void Main()
    {
        Application.EnableVisualStyles();
        var janela = new Form { Text = "Teste 2 — Manga Dash no Edge do Windows", Width = 1200, Height = 860, StartPosition = FormStartPosition.CenterScreen };
        var web = new WebView2 { Dock = DockStyle.Fill };
        web.CreationProperties = new CoreWebView2CreationProperties
        {
            UserDataFolder = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "EstanteTesteEdge")
        };
        janela.Controls.Add(web);
        janela.Load += async (s, e) =>
        {
            try
            {
                await web.EnsureCoreWebView2Async();
                web.CoreWebView2.NewWindowRequested += (o, a) => { a.Handled = true; };   // pop-ups de anúncio não abrem
                // a janela não sai do Manga Dash: anúncio que tenta levar para outro site é barrado
                web.CoreWebView2.NavigationStarting += (o, a) =>
                {
                    Uri u;
                    if (!Uri.TryCreate(a.Uri, UriKind.Absolute, out u)) { a.Cancel = true; return; }
                    string h = u.Host.ToLowerInvariant();
                    bool ok = h == "mangadash.net" || h.EndsWith(".mangadash.net") || h.EndsWith("challenges.cloudflare.com");
                    if (!ok) a.Cancel = true;
                };
                web.CoreWebView2.DocumentTitleChanged += (o, a) => { janela.Text = "Teste Edge — " + web.CoreWebView2.DocumentTitle; };
                web.CoreWebView2.Navigate("https://mangadash.net/");
            }
            catch (Exception ex)
            {
                MessageBox.Show("Não consegui abrir o Edge do Windows: " + ex.Message, "Teste Edge");
            }
        };
        Application.Run(janela);
    }
}
