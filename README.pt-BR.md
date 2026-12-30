# Super V

[![Licença: GPL v3 ou posterior](https://img.shields.io/badge/licen%C3%A7a-GPL--3.0--or--later-blue)](LICENSE)
![GNOME Shell 50](https://img.shields.io/badge/GNOME%20Shell-50-4a86cf)

[English](README.md) · **Português**

O histórico da área de transferência do Windows 11, no Ubuntu. Aperte **Super+V** (a tecla Windows e V), escolha algo que você copiou antes e ele é colado onde você estava digitando.

![Janela do Super V aberta sob o cursor de texto de um editor, com dois textos, uma imagem e um endereço fixado](docs/history.pt-BR.png)

A interface está em português do Brasil e em inglês, e segue o idioma do sistema.

## Índice

- [O que faz](#o-que-faz)
- [Requisitos](#requisitos)
- [Instalar](#instalar)
- [Como usar](#como-usar)
- [Configurações](#configurações)
- [Privacidade](#privacidade)
- [Limites](#limites)
- [Se algo não funcionar](#se-algo-não-funcionar)
- [Como funciona](#como-funciona)
- [Contribuir](#contribuir)

## O que faz

- Guarda os últimos 25 textos e imagens que você copiou.
- Abre ao lado do cursor de texto. Se o app não informa onde ele está, abre no ponteiro do mouse.
- Cola na hora, inclusive em terminais e no terminal do VS Code.
- Fixa o que você usa sempre. Itens fixados continuam lá depois de reiniciar e não somem com o **Limpar tudo**.
- Acompanha o tema claro ou escuro e a cor de destaque do sistema.

## Requisitos

GNOME Shell 50, a versão do Ubuntu 26.04. Para ver a sua:

```bash
gnome-shell --version
```

Foi feito e testado no Ubuntu. Outros sistemas com GNOME 50 devem funcionar, mas ninguém testou ainda.

## Instalar

### Pelo pacote .deb

1. Baixe o arquivo que termina em `.deb` da [última versão](https://github.com/furst-levy/super-v/releases/latest).

2. Abra com dois cliques, e a Central de Aplicativos oferece a instalação. Ou, na pasta onde você salvou o arquivo:

   ```bash
   sudo apt install ./gnome-shell-extension-super-v_*_all.deb
   ```

3. **Saia da sessão e entre de novo.** O GNOME só encontra extensões novas no login.

4. Abra o app **Extensões**, que é instalado junto com o pacote, e ligue o Super V. Este comando faz o mesmo:

   ```bash
   gnome-extensions enable super-v@furst-levy.github.io
   ```

Se você já tinha instalado o Super V de outro jeito, [remova](#remover) antes. Quando há duas cópias, o GNOME usa a da sua pasta pessoal.

### Pelo arquivo .zip

Este não pede senha de administrador e instala só para o seu usuário.

1. Baixe o `super-v.zip` da [última versão](https://github.com/furst-levy/super-v/releases/latest). Não descompacte.

2. Instale a partir da pasta onde você salvou o arquivo:

   ```bash
   gnome-extensions install --force super-v.zip
   ```

3. **Saia da sessão e entre de novo.** O GNOME só encontra extensões novas no login.

4. Ligue a extensão:

   ```bash
   gnome-extensions enable super-v@furst-levy.github.io
   ```

### Pelo código-fonte

```bash
git clone https://github.com/furst-levy/super-v.git
```

```bash
./super-v/install.sh
```

Depois **saia da sessão e entre de novo**. Ela liga sozinha.

### Atualizar

Repita a instalação com a versão nova, saia da sessão e entre de novo. Suas configurações e itens fixados continuam.

### Remover

Primeiro desligue, no app Extensões ou com este comando, para o GNOME receber o atalho de volta:

```bash
gnome-extensions disable super-v@furst-levy.github.io
```

Depois remova. Se você usou o pacote `.deb`:

```bash
sudo apt remove gnome-shell-extension-super-v
```

Se instalou de outro jeito:

```bash
gnome-extensions uninstall super-v@furst-levy.github.io
```

Nesse caso, o script `./uninstall.sh`, no código-fonte, faz os dois passos. Os itens fixados ficam em `~/.local/share/super-v` até você apagar essa pasta.

## Como usar

Copie normalmente, com Ctrl+C ou pelo menu de qualquer app. Depois:

| Tecla | Ação |
| --- | --- |
| Super+V ou Ctrl+Super+V | Abre e fecha |
| ↑ ↓ Home End | Escolhe um item |
| Enter ou clique | Cola |
| Delete | Tira do histórico |
| Esc ou clique fora | Fecha |

Cada item também tem um botão para excluir e outro para fixar.

> [!NOTE]
> O GNOME usa Super+V para abrir a lista de notificações. Enquanto o Super V está ligado, essa lista abre só com **Super+M**. Ao desligar a extensão, o Super+V volta para ela.

## Configurações

Ficam na engrenagem da janela.

![Janela de configurações do Super V](docs/settings.pt-BR.png)

| Configuração | Padrão |
| --- | --- |
| Atalho | Super+V e Ctrl+Super+V |
| Onde a janela abre: cursor de texto, ponteiro do mouse ou meio da tela | Cursor de texto |
| Colar na hora, ou só pôr o item na área de transferência | Colar na hora |
| Quantos itens guardar, de 5 a 100. Os fixados não contam | 25 |
| Guardar imagens | Ligado |
| Manter tudo depois de sair da sessão | Desligado |

## Privacidade

Um histórico da área de transferência vê tudo que você copia. Isto é o que acontece com o conteúdo:

- **Nada sai do seu computador.** A extensão não usa a rede.
- **O histórico fica na memória** e some quando você sai da sessão. Ele está numa pasta que só o seu usuário abre (`$XDG_RUNTIME_DIR/super-v`).
- **Só os itens fixados vão para o disco**, em `~/.local/share/super-v`, que só o seu usuário abre. Eles não são criptografados. Se você ligar *Manter tudo depois de sair da sessão*, tudo que você copiar vai para lá também.
- **Senhas marcadas como secretas ficam de fora.** Gerenciadores de senhas como o KeePassXC põem essa marca. Se o seu não põe, a senha parece um texto qualquer, e é preciso excluir o item à mão.

## Limites

- Um item antigo é colado como texto simples. O último item copiado mantém a formatação.
- Arquivos copiados no gerenciador de arquivos não entram no histórico, como no Windows.
- Textos acima de 1 MB e imagens acima de 16 MB ficam de fora.

## Se algo não funcionar

**O Super+V não faz nada.** Você saiu da sessão e entrou de novo depois de instalar? Se sim, veja o estado da extensão:

```bash
gnome-extensions info super-v@furst-levy.github.io
```

- `ACTIVE`: está ligada. Outra extensão pode estar usando o mesmo atalho, então tente escolher outro nas configurações.
- `INACTIVE` ou `INITIALIZED`: está desligada. Ligue com `gnome-extensions enable super-v@furst-levy.github.io`.
- `OUT OF DATE`: o seu GNOME Shell não é o 50.
- `ERROR`: [abra uma issue](https://github.com/furst-levy/super-v/issues) com as mensagens do comando mais abaixo.

**O item vai para a área de transferência, mas não é colado.** O app deve colar com um atalho que o Super V não conhece. Cole à mão e [abra uma issue](https://github.com/furst-levy/super-v/issues) com o nome do app, para ele ser incluído.

**Para ver as mensagens de erro:**

```bash
journalctl --user -b -o cat /usr/bin/gnome-shell | grep -i 'super.v'
```

Leia o resultado antes de compartilhar.

## Como funciona

No Wayland, o GNOME não deixa um app comum ler a área de transferência em segundo plano. Uma extensão roda dentro do próprio GNOME Shell, então pode perceber cada cópia, abrir uma janela sobre as outras e digitar o atalho de colar por você.

Esse atalho depende do app: Ctrl+V na maioria, Ctrl+Shift+V em terminais e Shift+Insert no VS Code e editores parecidos, onde funciona tanto no editor quanto no terminal.

O código é JavaScript puro, sem dependências. O [CONTRIBUTING.md](CONTRIBUTING.md) explica o papel de cada arquivo.

## Contribuir

Relatos de erro, ideias, traduções e código são bem-vindos, em português ou inglês. Comece pelo [CONTRIBUTING.md](CONTRIBUTING.md), que está em inglês. Quem participa segue o [código de conduta](CODE_OF_CONDUCT.md).

Achou um problema de segurança? Avise em particular, como explica o [SECURITY.md](SECURITY.md).

O que mudou em cada versão está no [changelog](CHANGELOG.md).

## Licença

[GPL-3.0-or-later](LICENSE). O Super V é um projeto independente, sem ligação com a Microsoft, a Canonical ou a GNOME Foundation.
