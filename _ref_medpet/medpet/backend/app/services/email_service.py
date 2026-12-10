import resend
import base64
from app.core.config import settings

resend.api_key = settings.RESEND_API_KEY


def send_prescription_email(recipient: str, pdf_path: str):
    with open(pdf_path, "rb") as f:
        pdf_content = base64.b64encode(f.read()).decode("utf-8")

    resend.Emails.send(
        {
            "from": "onboarding@resend.dev",
            "to": recipient,
            "subject": "Receita Veterinária",
            "html": "<p>Segue a receita em anexo.</p>",
            "attachments": [
                {
                    "filename": "receita.pdf",
                    "content": pdf_content,
                }
            ],
        }
    )
