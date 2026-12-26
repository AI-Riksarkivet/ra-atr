# Other Reading Models

ra-atr can also read with models that others have made. They need a server with OpenAI's API, such as vLLM, llama.cpp or
Ollama.

For print you rarely need one. On our test pages [Nemotron](server.md#nemotron-for-print) got 98.8 % of the words right and
the best of these models 99.6 %, but Nemotron took a second for a page and they took six to forty. Another model is worth it
if you have one running already, or if you cannot run vLLM. llama.cpp and Ollama also run on a Mac, on Windows, and without a
graphics card.

!!! warning "Not for old handwriting"

    None of them could read a page of Swedish court records from 1689. Some wrote nonsense. Others wrote fluent Swedish that
    is not on the page, and that is harder to notice. Take [Swemotron-HTR](server.md) for handwriting.

## Which one

We read two printed pages in English with each of these, a journal article and a page with a large table. They run on
vLLM 0.34.0.

| Model | Download | Licence | Words right | Shows where |
|---|---|---|---|---|
| [`lightonai/LightOnOCR-3-1B`](https://huggingface.co/lightonai/LightOnOCR-3-1B) | 2.0 GB | Apache 2.0 | 99.5 % | Yes |
| [`nvidia/NVIDIA-Nemotron-Parse-2.0`](https://huggingface.co/nvidia/NVIDIA-Nemotron-Parse-2.0) | 3.6 GB | OpenMDW 1.1 | 99.5 % | Yes |
| [`dots-studio/dots.mocr`](https://huggingface.co/dots-studio/dots.mocr) | 6.1 GB | MIT | 99.5 % | Yes |
| [`baidu/Unlimited-OCR-2`](https://huggingface.co/baidu/Unlimited-OCR-2) | 6.7 GB | MIT | 99.4 % | Yes |
| [`ibm-granite/granite-docling-258M`](https://huggingface.co/ibm-granite/granite-docling-258M) | 0.5 GB | Apache 2.0 | 99.4 % | Yes |
| [`datalab-to/surya-ocr-2.5`](https://huggingface.co/datalab-to/surya-ocr-2.5) | 1.4 GB | OpenRAIL, limited | 99.6 % | Yes |
| [`datalab-to/chandra-ocr-2`](https://huggingface.co/datalab-to/chandra-ocr-2) | 10.6 GB | OpenRAIL, limited | 99.4 % | Yes |
| [`Qwen/Qwen3.5-4B`](https://huggingface.co/Qwen/Qwen3.5-4B) | 9.3 GB | Apache 2.0 | 99.6 % | No |
| [`lightonai/LightOnOCR-2-1B`](https://huggingface.co/lightonai/LightOnOCR-2-1B) | 2.0 GB | Apache 2.0 | 99.5 % | No |
| [`zai-org/GLM-OCR`](https://huggingface.co/zai-org/GLM-OCR) | 2.7 GB | MIT | 94.9 % | No |
| [`allenai/olmOCR-2-7B-1025-FP8`](https://huggingface.co/allenai/olmOCR-2-7B-1025-FP8) | 10.1 GB | Apache 2.0 | 94.8 % | No |
| [`deepseek-ai/DeepSeek-OCR-2`](https://huggingface.co/deepseek-ai/DeepSeek-OCR-2) | 6.8 GB | Apache 2.0 | 91.2 % | Yes |

- **LightOnOCR-3-1B** is a good first choice: small, free to use, and the quickest of them here.
- **Shows where** means that ra-atr can draw the model's regions on the picture. Otherwise the text stands beside a picture
  without boxes. None of them says where each word is.
- **OpenRAIL, limited:** free for research, personal use and small companies. Others need a licence from the makers.
- **The last three** leave out what stands at the head and foot of a page, and DeepSeek-OCR-2 the footnotes too.

Two others are not in the table. The first `baidu/Unlimited-OCR` filled a page with text that is not there, and
`openbmb/MiniCPM-OCR-1.0` does not start with vLLM 0.34.0. ra-atr has a MiniCPM-OCR of its own that
[reads in the browser](webgpu.md).

## Start it

=== "vLLM"

    On Linux with an NVIDIA card. vLLM downloads the model itself:

    ``` bash
    docker run --gpus all --shm-size 4g -p 8000:8000 \
      -v ra-atr-vllm:/cache -e HOME=/cache -e VLLM_NO_USAGE_STATS=1 \
      vllm/vllm-openai:v0.34.0 lightonai/LightOnOCR-3-1B \
      --api-key choose-a-key --allowed-origins '["https://ra-atr.example.com"]' \
      --max-model-len 16384
    ```

    Put in your key and ra-atr's address, as in [the guide for Swemotron-HTR](server.md#2-start-vllm). It was ready after
    four minutes. The address to connect is `http://localhost:8000`.

    Some models want other options:

    - **Nemotron-Parse-2.0, DeepSeek-OCR-2 and granite-docling** go without `--max-model-len`. They end at 9,000 or 8,192
      tokens by themselves, and vLLM does not start if it is asked for more.
    - **Nemotron-Parse-2.0** needs `--trust-remote-code --dtype bfloat16`, and **dots.mocr** `--trust-remote-code`. vLLM then
      runs code from the model's repository, so do that only if you trust its makers.

=== "llama.cpp"

    [Install llama.cpp](https://github.com/ggml-org/llama.cpp/blob/master/docs/install.md), and then:

    ``` bash
    llama-server -hf ggml-org/LightOnOCR-2-1B-GGUF
    ```

    It downloads the model itself. The address to connect is `http://localhost:8080`.

    - With `-hf datalab-to/surya-ocr-2.5-gguf` you get Surya, which also shows where the text stands.
    - A page took 13 seconds on a graphics card, and 70 seconds on eight threads of a processor. The first half of that shows
      nothing yet.
    - It answers this computer alone, and there every web page that you open. With `--api-key` it wants a key. For others on
      the network add `--host 0.0.0.0`, and a key with it.

=== "Ollama"

    [Install Ollama](https://ollama.com/download), and then:

    ``` bash
    ollama pull glm-ocr
    ```

    The address to connect is `http://localhost:11434`. The first page can take minutes: Ollama loads the model when it is
    first asked.

    Ollama lets ra-atr in if you have opened it at `localhost`, and the desktop app on Linux and macOS. For any other address
    set `OLLAMA_ORIGINS` before Ollama starts, as [its documentation](https://docs.ollama.com/faq) describes:

    | You use | Set `OLLAMA_ORIGINS` to |
    |---|---|
    | ra-atr on a website | The website's address, such as `https://ra-atr.example.com` |
    | The desktop app on Windows | `http://tauri.localhost` |

Then connect it as [any server](server.md#4-connect-ra-atr). If it has several models, choose one under **Model**.

## Change the prompt

Many models read well only if they are asked in the words that they were trained with. ra-atr knows those words for most
models in the table, and asks every other model in words of its own, for the page as Markdown.

Under "Read with", **Prompt** shows what the model is asked. You can write your own there; look at the model's page on Hugging
Face for what its makers recommend. If you leave it empty, the model gets the picture alone. ra-atr keeps your prompt in this
browser, for this model.

![The window Read with, connected to a server. Below the name of the model, the prompt it is asked with: grounding](../images/prompt.webp){ width="616" height="652" loading=lazy }
/// caption
LightOnOCR-3 is asked with a single word
///

## What is different

- **The form of the answer does not matter.** ra-atr recognises Markdown, HTML, DocTags, and the forms that these models have
  of their own. It shows them all as headings, paragraphs, lists and tables.
- **Words** and **Attention** cannot be chosen, because these models do not say where a word stands.
- **Confidence** is shown, with vLLM, llama.cpp and Ollama alike. It says how sure the model was, and a model can be sure of
  text that it made up.
- **A model that repeats itself without end** is stopped, and the page is marked as incomplete.

## When something is wrong

| You see | Why |
|---|---|
| Fluent text that is not on the page | The model cannot read this hand, and goes on writing all the same. Try Swemotron-HTR |
| "�" in place of å, ä and ö | Surya 2.5 on vLLM 0.34.0. It writes them correctly on llama.cpp |
| "User-specified max_model_len (16384) is greater than the derived max_model_len" | Leave out `--max-model-len` |
| Hardly any text | The prompt may not suit the model. See what its makers recommend |
