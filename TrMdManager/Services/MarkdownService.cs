using Markdig;
using Microsoft.JSInterop;

namespace TrMdManager.Services
{
    public interface IMarkdownService
    {
        string ConvertToHtml(string markdown);
        string ConvertToMarkdown(string html);
    }

    /// <summary>
    /// Markdown to HTML through Markdig, with GitHub's extensions: tables, task lists, nested lists,
    /// strikethrough, autolinks, footnotes and heading ids. Raw HTML in the text is not passed through.
    /// </summary>
    public class MarkdownService : IMarkdownService
    {
        private static readonly MarkdownPipeline Pipeline = new MarkdownPipelineBuilder()
            .UseAdvancedExtensions()
            .UseEmojiAndSmiley()
            .DisableHtml()
            .Build();

        private readonly IJSRuntime? _jsRuntime;

        public MarkdownService()
        {
        }

        public MarkdownService(IJSRuntime jsRuntime)
        {
            _jsRuntime = jsRuntime;
        }

        public string ConvertToHtml(string markdown)
        {
            if (string.IsNullOrEmpty(markdown))
                return string.Empty;
            return Markdown.ToHtml(markdown, Pipeline);
        }

        public string ConvertToMarkdown(string html)
        {
            return html;
        }
    }
}
