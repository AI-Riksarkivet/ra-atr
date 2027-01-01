# A Server That Reads (vLLM)

A server with a graphics card can read for ra-atr. Then the browser downloads no model, any laptop or tablet will do, and
a page takes about a second. The pages are sent to that server, and one is enough for many people.

This page sets up [vLLM](https://docs.vllm.ai) with Swemotron-HTR, for handwriting. [Nemotron](#nemotron-for-print), for
print, works the same way. So do [models that others have made](other-models.md), also with llama.cpp or Ollama. Line models
such as the Swedish Lion need [another kind of server](#other-kinds-of-server).

## What you need

- **Linux and an NVIDIA card** with 6 GB of memory free. We have used an RTX PRO 6000, and no other.
- **Docker** with the [NVIDIA Container Toolkit](https://docs.nvidia.com/datacenter/cloud-native/container-toolkit/latest/install-guide.html),
  or Python 3.12.
- **Room on the disk:** 3 GB for the model, and for vLLM 36 GB with Docker or 19 GB with Python.

## Set it up

### 1. Download the model

The command `hf` comes with `pip install huggingface_hub`. You need no account.

``` bash
hf download Gabriel/diffu-nemotron-parse-htr --local-dir reader \
  --exclude "onnx/*" --exclude "runs/*"
```

### 2. Start vLLM

Put in a key of your own, and the address that ra-atr has in your browser: `https://` and the port included, and no slash
at the end.

=== "Docker"

    ``` bash
    docker run --gpus all --shm-size 4g -p 8000:8000 \
      -v "$PWD/reader:/reader:ro" -v ra-atr-vllm:/cache -e HOME=/cache \
      -e PYTHONPATH=/reader/logitsprocs:/reader/serving \
      -e NO_REPEAT_NGRAM=10 -e REPETITION_STOP=10 -e DROP_REPEATED_BLOCKS=near \
      -e VLLM_NO_USAGE_STATS=1 \
      vllm/vllm-openai:v0.34.0 /reader --served-model-name swemotron-htr \
      --api-key choose-a-key --allowed-origins '["https://ra-atr.example.com"]' \
      --trust-remote-code --max-model-len 16384 \
      --override-generation-config '{"repetition_penalty": 1.0, "temperature": 0, "skip_special_tokens": false}' \
      --logits-processors no_repeat_ngram:NoRepeatNGram repetition_stop:RepetitionStop \
      --middleware drop_repeated_blocks.DropRepeatedBlocks \
      --speculative-config '{"method": "dflash", "model": "/reader/dflash2", "num_speculative_tokens": 16}'
    ```

=== "Python"

    ``` bash
    python3.12 -m venv .venv && source .venv/bin/activate
    pip install vllm==0.34.0
    vllm download-kernels

    export PYTHONPATH=$PWD/reader/logitsprocs:$PWD/reader/serving
    export NO_REPEAT_NGRAM=10 REPETITION_STOP=10 DROP_REPEATED_BLOCKS=near
    export VLLM_NO_USAGE_STATS=1

    vllm serve reader --served-model-name swemotron-htr \
      --api-key choose-a-key --allowed-origins '["https://ra-atr.example.com"]' \
      --trust-remote-code --max-model-len 16384 \
      --override-generation-config '{"repetition_penalty": 1.0, "temperature": 0, "skip_special_tokens": false}' \
      --logits-processors no_repeat_ngram:NoRepeatNGram repetition_stop:RepetitionStop \
      --middleware drop_repeated_blocks.DropRepeatedBlocks \
      --speculative-config '{"method": "dflash", "model": "reader/dflash2", "num_speculative_tokens": 16}'
    ```

    Do not leave out `vllm download-kernels`. It fetches code for the graphics card, which vLLM would otherwise compile by
    itself at the first start. Here it had not finished with that after nine minutes.

It is ready when it writes "Application startup complete". That took four minutes the first time, and one minute after that:
vLLM keeps what it has worked out for your card (with Docker in the volume for `/cache`).

- **`--allowed-origins`** lets ra-atr in. A browser does not let a page ask another server unless that server allows it, and
  vLLM 0.34 allows none until it is told to. For the [desktop app](desktop.md) the address is `tauri://localhost` on Linux
  and macOS, and `http://tauri.localhost` on Windows. Several stand in one list: `'["https://ra-atr.example.com",
  "tauri://localhost"]'`.
- **`VLLM_NO_USAGE_STATS`** keeps vLLM from [reporting to its makers](https://docs.vllm.ai/en/stable/usage/usage_stats.html)
  how it is used, which it does by default.
- **The last four options** are the rules by which the model's authors decode it, and a small second model, the drafter, that
  makes it faster.

### 3. See whether it answers

``` bash
curl -i http://localhost:8000/v1/models \
  -H "Authorization: Bearer choose-a-key" -H "Origin: https://ra-atr.example.com"
```

The answer should begin with `200`, have a line `access-control-allow-origin` with ra-atr's address, and name
`swemotron-htr`. If that line is missing, `--allowed-origins` does not hold the address as you gave it here.

### 4. Connect ra-atr

Press the button at the top right, choose **On a server**, and type the server's address, such as
`http://localhost:8000`. If it wants a key, a field for that comes up. The model's name with a green dot tells you that it
works.

<div class="grid" markdown>

![The window Read with, On a server: the address, a message that the server does not let the app in, and a field for its key](../images/server-key.webp){ width="712" height="762" loading=lazy }
/// caption
The server wants its key
///

![The same window with the name of the model, the address of the server and a green dot](../images/server.webp){ width="712" height="762" loading=lazy }
/// caption
Connected
///

</div>

ra-atr remembers the address and connects by itself the next time. It keeps the key only until you close the window. If the
server is off by then, ra-atr says so when you want to read, and waits for it.

You can restart the server while a volume is read. ra-atr asks it again by itself, and
[goes on](../guide/read.md#long-readings) when it is back.

## When it does not connect

| It says | Look at |
|---|---|
| "The server does not answer" | Is it still starting? Does the `curl` above get an answer from the computer that your browser runs on? |
| "A server is there, but it does not let this app in" | Type the key. If that is not it, `--allowed-origins` has to hold ra-atr's address exactly as the browser shows it |
| "The server wants a key, or another than it got" | The key after `--api-key` |
| "The browser does not let this page ask that server" | ra-atr came over HTTPS, and the server has only HTTP. See [below](#on-the-network) |
| "The browser does not let the app reach your computer or network" | You have said no when the browser asked. Allow it in the browser's settings for ra-atr's site |
| "Inside another page, the app cannot reach your own servers" | On `huggingface.co`, open ra-atr in a window of its own. What you have open does not come along, since the browser keeps the two apart |
| "The server cannot read right now" | It is starting, or has more to do than it can take |
| "No server that can read pages is there" | Something answers there that ra-atr does not know. Is it the right port? |

It connects, but something is missing:

| You see | Why |
|---|---|
| "Confidence not known" beside the text | The server gives no probabilities. vLLM does; something between it and ra-atr may leave them out (`logprobs`) |
| **Words** and **Attention** cannot be chosen | The server does not say [where each word is](#show-where-each-word-is) |
| "The model did not say where on the page its text stands" | Some [other models](other-models.md#which-one) write only the text |

## Show where each word is

vLLM's answers do not say where on the page the model looked, so ra-atr can show regions but no words. A plug-in from the
model's own repository adds that. ra-atr finds out by itself whether a server has it.

=== "Docker"

    Change one line, and add another:

    ``` bash
      -e PYTHONPATH=/reader/logitsprocs:/reader/serving:/reader/serving/plugins \
      -e VLLM_PLUGINS=reader_word_positions \
    ```

=== "Python"

    Before you start vLLM:

    ``` bash
    export PYTHONPATH=$PYTHONPATH:$PWD/reader/serving/plugins
    export VLLM_PLUGINS=reader_word_positions
    ```

And add this at the end of the command, after a backslash, for either:

``` bash
  --enable-return-routed-experts --enable-prefix-caching \
  --hf-overrides '{"architectures": ["RadioMBartPrefixWithPeaks"], "decoder": {"num_experts": 65536, "num_experts_per_tok": 1, "num_layer_visits": 1}}'
```

A page then appears all at once when it is read, not while it is written: vLLM leaves the places out of an answer that it
sends bit by bit. According to the plug-in's authors the text stays the same, and reading takes 1.4 % longer.

## How fast, and how much of the card

On one RTX PRO 6000 that other programs were using too:

| What is read | Time |
|---|---|
| A handwritten page | 0.8 s, and its first words after half a second |
| The same without the drafter (`--speculative-config`) | 2.1 s |
| A page of a whole volume, four being read at once | 0.3 to 0.4 s |
| A volume of 1,000 scans, which are 1,329 pages | 6 and a half minutes |

With the drafter the text is not always letter for letter the same. On 35 pages it was no worse.

ra-atr sends four pages at once when it reads a volume. If the server answers that it is busy (429 or 503), it sends fewer.

vLLM takes nearly all of the card's memory for itself. If other programs use the card too, add these options, which hold it
to about 5 GB:

``` bash
  --gpu-memory-utilization 0.08 --kv-cache-memory-bytes 2147483648 --max-num-seqs 4
```

`--gpu-memory-utilization` is a share of the card, here of 96 GB. Give a smaller card a larger one.

## On the network

- **HTTPS.** If people open ra-atr over HTTPS, the server needs HTTPS too: browsers do not let a secure page ask an open
  address. Put a web server with a certificate before it.
- **Your own computer or network** is an exception in Chrome and Edge. They ask you whether the page may reach it
  ([Local Network Access](https://developer.chrome.com/blog/local-network-access)), and after a yes plain HTTP will do.
  Other browsers allow at most a server on the same computer.
- **A key.** Whoever reaches the server can use it, so give it one, as above. Everyone who connects it needs the key.

## Nemotron, for print

Its rules come with the model, so the command is shorter. With Docker:

``` bash
hf download nvidia/Nemotron-3.5-Parse --local-dir parse

docker run --gpus all --shm-size 4g -p 8000:8000 \
  -v "$PWD/parse:/parse:ro" -v ra-atr-vllm:/cache -e HOME=/cache \
  -e VLLM_NO_USAGE_STATS=1 \
  vllm/vllm-openai:v0.34.0 /parse --served-model-name nemotron \
  --api-key choose-a-key --allowed-origins '["https://ra-atr.example.com"]' \
  --trust-remote-code --max-model-len 16384 \
  --speculative-config '{"method": "dflash", "model": "/parse/dflash2", "num_speculative_tokens": 16}'
```

The plug-in for [the places of words](#show-where-each-word-is) works with it as well. It is in the folder
`serving/plugins` of the model for handwriting.

## Similar pictures

**Similar** and **Find pictures of**, among
[the pictures of a volume](../guide/volumes.md#find-a-picture-by-what-it-shows), take some seconds a picture on a computer without
a graphics card. A server does it in a tenth of a second, and the browser downloads nothing. It is a server of its own, beside the
one that reads, and needs vLLM 0.35 or later:

``` bash
hf download google/embeddinggemma-2 --local-dir pictures

docker run --gpus all --shm-size 2g -p 8001:8000 \
  -v "$PWD/pictures:/pictures:ro" -v ra-atr-vllm-pictures:/cache -e HOME=/cache \
  -e HF_HUB_OFFLINE=1 -e VLLM_NO_USAGE_STATS=1 \
  vllm/vllm-openai:v0.36.0 /pictures --served-model-name embeddinggemma-2 \
  --runner pooling --max-model-len 2048 --gpu-memory-utilization 0.06 \
  --limit-mm-per-prompt '{"image":1,"audio":0,"video":0}' \
  --api-key choose-a-key --allowed-origins '["https://ra-atr.example.com"]'
```

It takes 3 GB of the card. `--gpu-memory-utilization` is a share of the card that it may use, here of 96 GB: for a card of 24 GB
write 0.25.

Press the button at the top right in ra-atr, choose **On a server**, and type the address under **Find similar pictures**, such as
`http://localhost:8001`. From then on the pictures are sent there when you press **Similar** or **Find**, search with a
picture of your own, or search for pictures in all volumes. ra-atr remembers the address, and the key until you close the
window. **Disconnect** has your own computer do it again.

On 1,885 pictures the server found the like ones as well as the model's authors' own program does, and slightly better than the smaller
version in the browser. If the server does not answer, ra-atr says so. It does not download the model in its place.

## The authors' own server

The authors of Swemotron-HTR have made it faster than plain vLLM is, on cards of NVIDIA's Blackwell generation. The folder
[`serving`](https://huggingface.co/Gabriel/diffu-nemotron-parse-htr/tree/main/serving) in the model's repository has scripts
that build and start it. An image has it ready:

``` bash
docker run --gpus all --shm-size 4g -p 8000:8000 \
  -v "$PWD/reader:/model:ro" -v reader-cache:/cache -e VLLM_NO_USAGE_STATS=1 \
  -e EXTRA='--api-key choose-a-key --allowed-origins ["https://ra-atr.example.com"] --served-model-name swemotron-htr' \
  cr.hf.co/gabriel/diffu-nemotron-parse-htr-vllm:latest /model
```

- `EXTRA` takes more of vLLM's options, divided by spaces. So write a list in it without any.
- It takes 45 % of the card's memory. `-e FRACTION=0.2` makes that 20 %.
- The image of 15 December 2026, which we have tried, cannot show where each word is.

## A rented server

Hugging Face's [Inference Endpoints](https://huggingface.co/docs/inference-endpoints) run vLLM on a card that you pay for
by the minute, and can switch it off while nobody uses it. A card with 24 GB (NVIDIA L4)
[cost](https://huggingface.co/docs/inference-endpoints/pricing) 0.70 to 0.80 dollars an hour in December 2026.

!!! warning "Not tried"

    We have not read with one. This is what their documentation says, put together with the image that we have tried here.

1. Create an endpoint for `Gabriel/diffu-nemotron-parse-htr` with the
   [engine vLLM](https://huggingface.co/docs/inference-endpoints/engines/vllm) and the image `vllm/vllm-openai:v0.34.0`.
2. Give it the options above as *container arguments*, and `PYTHONPATH` and the rest as environment variables. The model lies
   in `/repository` there, so write that in place of `/reader`.
3. Set the access to **Public**, and protect it with vLLM's own `--api-key`. With the other settings Hugging Face asks for a
   token before a request reaches vLLM, and its documentation does not say whether a browser gets past that.

An endpoint that has switched itself off answers `502` until it runs again, which can take minutes. Until then ra-atr says
that the server cannot read right now.

## Other kinds of server

ra-atr asks what answers at an address, and takes any of three kinds:

| Kind | Models | What it gives |
|---|---|---|
| A server with OpenAI's API, such as vLLM, llama.cpp or Ollama | Swemotron-HTR, Nemotron, and [others that read pictures](other-models.md) | Text, headings and tables in reading order. With most models also where they stand, and with the plug-in the place of each word |
| A server that speaks the [model protocol of Riksarkivet's workbench](https://github.com/AI-Riksarkivet/workbench/blob/main/docs/model-protocol.md), version 1 | Any. Line models such as YOLO with TrOCR cannot run in vLLM, and can behind [Ray Serve](https://docs.ray.io/en/latest/serve/index.html) | Regions and lines with their places |
| This project's own GPU server | The Swedish Lion and its detection models | Lines with their places |

### OpenAI's API

ra-atr asks `/v1/models` and then `/v1/chat/completions`, with the picture and a prompt that suits the model. Besides, it
asks for:

- `logprobs`, from which it works out how sure the model was.
- `skip_special_tokens` and `continue_final_message`, with Swemotron-HTR and Nemotron.
- `chat_template_kwargs` and `reasoning_effort`, with a model that it does not know. They ask it to write at once, or to
  think little before.
- `response_format`, where such a model is [asked for regions](other-models.md#ask-for-regions).

If a server refuses one of the fields that a model can do without, ra-atr leaves it out from then on. The requests are in
`frontend/packages/reading/src/endpoint.ts`, and what each model is asked in `manners.ts` beside it.

### The model protocol

A new server is best written for this one. ra-atr asks `/v1/models` and `/v1/proposals`. The schema is
[published as OpenAPI](https://github.com/AI-Riksarkivet/workbench/blob/main/docs/model-protocol-openapi.json), and the
workbench can use the server too.

- The protocol does not say that a browser has to be let in, so add the headers for that (CORS).
- Answer `/v1/models` while a page is read, too. ra-atr asks for it after a minute of silence, to learn whether the
  server is still there. If a server says nothing at all for a quarter of an hour, ra-atr takes it for gone.
- What works together behind one of its models is up to the server, such as a line detector with a line reader after it.

### This project's GPU server

It is known by its `/health`, which names the graphics card: `{"gpu": {"name": …}}`. After that ra-atr asks `/upload-image`,
`/detect-layout`, `/detect-lines` and `/transcribe`.

When nothing was chosen before, the desktop app, and the app at `localhost`, look for one at `localhost:8080`.
